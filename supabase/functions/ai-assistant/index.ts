import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // User-scoped client enforces RLS on every query
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { organizationId, storeId, conversationId, question } = await req.json();
    if (!organizationId || !question?.trim()) {
      return new Response(JSON.stringify({ error: 'organizationId and question are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verify permission via RPC
    const { data: hasPerm, error: permErr } = await userClient.rpc('has_org_permission', {
      p_org_id: organizationId,
      p_perm_code: 'use_ai_assistant',
    });
    if (permErr || !hasPerm) {
      return new Response(JSON.stringify({ error: 'Permission denied for AI Assistant' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Check subscription AI quota
    const { data: sub } = await userClient
      .from('subscriptions')
      .select('id, ai_queries_used, plan:subscription_plans(name, max_ai_queries_monthly)')
      .eq('organization_id', organizationId)
      .single();

    const maxQueries = sub?.plan?.max_ai_queries_monthly ?? 10;
    const usedQueries = sub?.ai_queries_used ?? 0;
    if (usedQueries >= maxQueries) {
      return new Response(
        JSON.stringify({
          error: `Monthly AI query limit (${maxQueries}) reached on your ${sub?.plan?.name ?? 'current'} plan. Please upgrade to continue.`,
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch real authorized business context via userClient (RLS-scoped)
    const now = new Date();
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();

    let salesQuery = userClient
      .from('sales')
      .select('id, invoice_number, grand_total, subtotal, tax_amount, discount_amount, payment_method, status, created_at, store_id')
      .eq('organization_id', organizationId)
      .gte('created_at', startOfLastMonth)
      .neq('status', 'cancelled')
      .neq('status', 'refunded');

    if (storeId) salesQuery = salesQuery.eq('store_id', storeId);
    const { data: salesData } = await salesQuery;

    const { data: saleItemsData } = await userClient
      .from('sale_items')
      .select('product_id, product_name, quantity, cost_price, line_total, created_at')
      .eq('organization_id', organizationId)
      .gte('created_at', startOfLastMonth);

    let invQuery = userClient
      .from('inventory')
      .select('quantity, store_id, product:products(id, name, sku, min_stock, selling_price, purchase_price, category:categories(name))')
      .eq('organization_id', organizationId);
    if (storeId) invQuery = invQuery.eq('store_id', storeId);
    const { data: inventoryData } = await invQuery;

    let expQuery = userClient
      .from('expenses')
      .select('category, title, amount, expense_date')
      .eq('organization_id', organizationId)
      .gte('expense_date', startOfLastMonth.slice(0, 10));
    if (storeId) expQuery = expQuery.eq('store_id', storeId);
    const { data: expensesData } = await expQuery;

    // Aggregate real metrics
    const thisMonthSales = (salesData || []).filter((s) => s.created_at >= startOfThisMonth);
    const lastMonthSales = (salesData || []).filter((s) => s.created_at < startOfThisMonth);
    const thisMonthRevenue = thisMonthSales.reduce((acc, s) => acc + Number(s.grand_total || 0), 0);
    const lastMonthRevenue = lastMonthSales.reduce((acc, s) => acc + Number(s.grand_total || 0), 0);

    const thisMonthExpenses = (expensesData || [])
      .filter((e) => e.expense_date >= startOfThisMonth.slice(0, 10))
      .reduce((acc, e) => acc + Number(e.amount || 0), 0);

    const productTotals: Record<string, { name: string; qty: number; revenue: number; cost: number }> = {};
    for (const item of saleItemsData || []) {
      if (item.created_at < startOfThisMonth) continue;
      if (!productTotals[item.product_id]) {
        productTotals[item.product_id] = { name: item.product_name, qty: 0, revenue: 0, cost: 0 };
      }
      productTotals[item.product_id].qty += Number(item.quantity || 0);
      productTotals[item.product_id].revenue += Number(item.line_total || 0);
      productTotals[item.product_id].cost += Number(item.cost_price || 0) * Number(item.quantity || 0);
    }

    const topProducts = Object.values(productTotals)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    const lowStockItems = (inventoryData || [])
      .filter((i: any) => i.product && Number(i.quantity) <= Number(i.product.min_stock))
      .map((i: any) => ({
        name: i.product.name,
        sku: i.product.sku,
        quantity: Number(i.quantity),
        min_stock: Number(i.product.min_stock),
        category: i.product.category?.name || 'Uncategorized',
      }));

    const contextSummary = {
      period: { currentMonthStart: startOfThisMonth.slice(0, 10), today: now.toISOString().slice(0, 10) },
      thisMonth: {
        ordersCount: thisMonthSales.length,
        totalSalesRevenue: Number(thisMonthRevenue.toFixed(2)),
        totalExpenses: Number(thisMonthExpenses.toFixed(2)),
      },
      lastMonth: {
        ordersCount: lastMonthSales.length,
        totalSalesRevenue: Number(lastMonthRevenue.toFixed(2)),
      },
      topProductsThisMonth: topProducts,
      lowAndOutOfStockProducts: lowStockItems.slice(0, 20),
      expenseBreakdownThisMonth: (expensesData || [])
        .filter((e) => e.expense_date >= startOfThisMonth.slice(0, 10))
        .reduce((acc: Record<string, number>, e) => {
          acc[e.category] = (acc[e.category] || 0) + Number(e.amount || 0);
          return acc;
        }, {}),
    };

    let answer = '';
    const openAiKey = Deno.env.get('OPENAI_API_KEY');
    const llmModel = Deno.env.get('LLM_MODEL') || 'gpt-4o-mini';

    if (openAiKey) {
      const llmRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: llmModel,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'You are ShopAI Assistant, a strict read-only retail analytics advisor. Answer ONLY using the verified JSON business data provided below. Never invent numbers, products, or sales. Clearly distinguish revenue from profit. Format concisely with bullet points when helpful.',
            },
            {
              role: 'user',
              content: `Verified Business Data:\n${JSON.stringify(contextSummary, null, 2)}\n\nUser Question: ${question}`,
            },
          ],
        }),
      });

      if (!llmRes.ok) {
        const errText = await llmRes.text();
        throw new Error(`LLM API error: ${errText}`);
      }
      const llmJson = await llmRes.json();
      answer = llmJson.choices?.[0]?.message?.content || 'Unable to generate an answer.';
    } else {
      // Deterministic verified-data summary when OPENAI_API_KEY is not configured
      const growthPct =
        lastMonthRevenue > 0
          ? (((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100).toFixed(1)
          : null;
      answer = [
        `**ShopAI Verified Business Snapshot** *(LLM key not configured — showing real database metrics)*`,
        `- **This Month Sales:** ₹${thisMonthRevenue.toLocaleString('en-IN')} across **${thisMonthSales.length}** orders`,
        `- **Last Month Sales:** ₹${lastMonthRevenue.toLocaleString('en-IN')} across **${lastMonthSales.length}** orders${growthPct !== null ? ` (${Number(growthPct) >= 0 ? '+' : ''}${growthPct}% MoM)` : ''}`,
        `- **This Month Expenses:** ₹${thisMonthExpenses.toLocaleString('en-IN')}`,
        `- **Top Selling Products:** ${topProducts.length ? topProducts.slice(0, 5).map((p) => `${p.name} (${p.qty} units, ₹${p.revenue.toFixed(0)})`).join(', ') : 'No sales recorded this month yet.'}`,
        `- **Low / Out-of-Stock Alerts:** ${lowStockItems.length ? lowStockItems.slice(0, 5).map((i) => `${i.name} (${i.quantity}/${i.min_stock})`).join(', ') : 'All tracked items are above minimum stock.'}`,
      ].join('\n');
    }

    // Persist conversation & messages
    let convId = conversationId;
    if (!convId) {
      const { data: conv } = await userClient
        .from('ai_conversations')
        .insert({
          organization_id: organizationId,
          user_id: user.id,
          title: question.trim().slice(0, 60),
        })
        .select('id')
        .single();
      convId = conv?.id;
    }

    if (convId) {
      await userClient.from('ai_messages').insert([
        { organization_id: organizationId, conversation_id: convId, role: 'user', content: question },
        {
          organization_id: organizationId,
          conversation_id: convId,
          role: 'assistant',
          content: answer,
          metadata: { context_snapshot: contextSummary },
        },
      ]);
    }

    // Increment AI usage safely via service role
    if (sub?.id) {
      await adminClient
        .from('subscriptions')
        .update({ ai_queries_used: usedQueries + 1 })
        .eq('id', sub.id);
    }

    return new Response(
      JSON.stringify({
        conversationId: convId,
        answer,
        usage: { used: usedQueries + 1, limit: maxQueries },
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
