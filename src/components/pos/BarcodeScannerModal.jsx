import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { AlertCircle, Camera, RefreshCw, Upload } from 'lucide-react';
import { Button, Input, Modal } from '../common';

export function BarcodeScannerModal({ open, onClose, onDetected }) {
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [status, setStatus] = useState('idle'); // idle | starting | active | error
  const [errorMessage, setErrorMessage] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  const scannerRef = useRef(null);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let html5QrCode = null;

    const stopScanner = async (instance) => {
      if (!instance) return;
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors during unmount
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors
      }
    };

    const startCamera = async () => {
      setStatus('starting');
      setErrorMessage('');

      // Wait one frame so Modal DOM container is mounted
      await new Promise((r) => requestAnimationFrame(r));
      if (cancelled) return;

      const container = document.getElementById('pos-barcode-reader');
      if (!container) return;

      try {
        html5QrCode = new Html5Qrcode('pos-barcode-reader');
        scannerRef.current = html5QrCode;

        const devices = await Html5Qrcode.getCameras();
        if (cancelled) {
          await stopScanner(html5QrCode);
          return;
        }

        if (!devices || devices.length === 0) {
          setCameras([]);
          setStatus('error');
          setErrorMessage('No camera detected on this device. You can upload a barcode image or enter the code below.');
          return;
        }

        setCameras(devices);
        const preferred =
          devices.find((d) => d.id === selectedCameraId) ||
          devices.find((d) => /back|rear|environment/i.test(d.label)) ||
          devices[0];

        if (!selectedCameraId) {
          setSelectedCameraId(preferred.id);
        }

        await html5QrCode.start(
          preferred.id,
          {
            fps: 10,
            qrbox: { width: 260, height: 150 },
            aspectRatio: 1.6,
          },
          (decodedText) => {
            if (cancelled) return;
            cancelled = true;
            stopScanner(html5QrCode).finally(() => {
              onDetectedRef.current?.(decodedText);
            });
          },
          () => {}
        );

        if (cancelled) {
          await stopScanner(html5QrCode);
          return;
        }
        setStatus('active');
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        const msg = String(err?.message || err || '');
        if (/NotAllowedError|Permission/i.test(msg)) {
          setErrorMessage(
            'Camera permission was denied. Allow camera access in your browser address bar and click Retry Camera.'
          );
        } else if (/NotFoundError|Requested device not found/i.test(msg)) {
          setErrorMessage('No usable camera was found. Try uploading a barcode image or typing the barcode below.');
        } else if (!window.isSecureContext) {
          setErrorMessage('Camera access requires HTTPS or localhost.');
        } else {
          setErrorMessage(msg || 'Unable to start camera.');
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      const active = scannerRef.current || html5QrCode;
      scannerRef.current = null;
      stopScanner(active);
    };
  }, [open, selectedCameraId, retryCount]);

  const handleImageScan = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      setErrorMessage('');
      let instance = scannerRef.current;
      if (instance?.isScanning) {
        await instance.stop();
      }
      if (!instance) {
        instance = new Html5Qrcode('pos-barcode-reader');
        scannerRef.current = instance;
      }
      const decoded = await instance.scanFile(file, true);
      onDetectedRef.current?.(decoded);
    } catch {
      setErrorMessage('Could not detect a valid barcode or QR code in that image.');
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetectedRef.current?.(manualCode.trim());
    setManualCode('');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scan Product Barcode"
      subtitle="Point your camera at an EAN/UPC/Code128/QR barcode, upload an image, or enter manually"
      size="md"
    >
      <div className="space-y-4">
        {cameras.length > 1 && (
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-[#64748B]">Camera:</label>
            <select
              value={selectedCameraId}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="flex-1 h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-xs text-[#0F172A]"
            >
              {cameras.map((cam, idx) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="relative rounded-[12px] overflow-hidden border border-[#E2E8F0] bg-[#0F172A] min-h-[240px] flex items-center justify-center">
          <div id="pos-barcode-reader" className="w-full" />
          {status === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#F8FAFC] text-[#64748B] text-xs">
              <Camera className="h-6 w-6 text-[#2563EB] animate-pulse" />
              <span>Requesting camera access...</span>
            </div>
          )}
          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 bg-[#F8FAFC] text-center">
              <div className="h-10 w-10 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center">
                <AlertCircle className="h-5 w-5" />
              </div>
              <p className="text-xs text-[#475569] max-w-sm">{errorMessage}</p>
              <Button
                size="sm"
                variant="secondary"
                icon={RefreshCw}
                onClick={() => setRetryCount((c) => c + 1)}
              >
                Retry Camera
              </Button>
            </div>
          )}
        </div>

        {status === 'active' && errorMessage && (
          <p className="text-xs text-[#DC2626]">{errorMessage}</p>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5 pt-2 border-t border-[#E2E8F0]">
          <form onSubmit={handleManualSubmit} className="flex-1 flex items-end gap-2">
            <Input
              label="Manual Barcode / SKU"
              placeholder="Enter barcode or SKU..."
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              containerClassName="flex-1"
            />
            <Button type="submit" size="md" disabled={!manualCode.trim()}>
              Add
            </Button>
          </form>

          <label className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-[10px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#0F172A] cursor-pointer shrink-0">
            <Upload className="h-3.5 w-3.5 text-[#2563EB]" />
            <span>Scan Image File</span>
            <input type="file" accept="image/*" className="hidden" onChange={handleImageScan} />
          </label>
        </div>
      </div>
    </Modal>
  );
}
