import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

class _FakeThermalTransport implements ThermalPrinterTransport, BluetoothPrinterDiscovery {
  _FakeThermalTransport({required this.label, this.devices = const <BluetoothPrinterDevice>[]});

  final String label;
  final List<BluetoothPrinterDevice> devices;
  final List<ThermalPrinterConfig> calls = <ThermalPrinterConfig>[];
  Uint8List? lastBytes;

  @override
  Future<ThermalPrintResult> sendBytes({
    required ThermalPrinterConfig config,
    required Uint8List bytes,
  }) async {
    calls.add(config);
    lastBytes = bytes;
    return ThermalPrintResult(ok: true, message: '$label printed ${bytes.length} bytes');
  }

  @override
  Future<List<BluetoothPrinterDevice>> listPairedDevices() async => devices;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('EscPosReceiptEncoder', () {
    test('exposes standard 203 DPI thermal head dot widths', () {
      expect(ThermalPaperWidth.mm80.dotWidth, 576);
      expect(ThermalPaperWidth.mm58.dotWidth, 384);
    });

    test(
      'encodes 80mm receipt with init, offline banner, totals, drawer kick, and partial cut',
      () {
        const encoder = EscPosReceiptEncoder(paperWidth: ThermalPaperWidth.mm80);
        final bytes = encoder.encodeReceipt(
          const EscPosReceiptDocument(
            shopName: 'Duwun Star Electronic Shop',
            shopPhone: '09-400000001',
            documentNumber: 'OFF-POS-20261228-0001',
            isOfflineReceipt: true,
            issuedAtLabel: '2026-12-28 23:45',
            cashierName: 'Main Cashier',
            customerName: 'Walk-in Customer',
            lines: <EscPosReceiptLine>[
              EscPosReceiptLine(
                name: 'LED Bulb 12W',
                quantityLabel: '2 pcs',
                unitPriceLabel: '5,000 MMK',
                lineTotalLabel: '10,000 MMK',
              ),
            ],
            subtotalLabel: '10,000 MMK',
            grandTotalLabel: '10,000 MMK',
            paymentMethodLabel: 'CASH',
            amountTenderedLabel: '15,000 MMK',
            changeDueLabel: '5,000 MMK',
            footerNote: 'Thank you!',
          ),
          openCashDrawer: true,
          cutPaper: true,
        );

        // Starts with ESC @
        expect(bytes.sublist(0, 2), EscPosReceiptEncoder.cmdInit);
        // Ends with GS V 66 3 partial cut
        expect(bytes.sublist(bytes.length - 4), EscPosReceiptEncoder.cmdPartialCut);
        final decoded = utf8.decode(bytes, allowMalformed: true);
        expect(decoded, contains('Duwun Star Electronic Shop'));
        expect(decoded, contains('[OFFLINE RECEIPT - PENDING SYNC]'));
        expect(decoded, contains('OFF-POS-20261228-0001'));
        expect(decoded, contains('LED Bulb 12W'));
        expect(decoded, contains('5,000 MMK'));
      },
    );

    test('encodes split-payment tender lines with optional reference numbers', () {
      const encoder = EscPosReceiptEncoder(paperWidth: ThermalPaperWidth.mm80);
      final bytes = encoder.encodeReceipt(
        const EscPosReceiptDocument(
          shopName: 'Duwun Star Retail',
          documentNumber: 'INV-20261229-0042',
          issuedAtLabel: '2026-12-29 14:20',
          cashierName: 'Cashier A',
          customerName: 'U Kyaw',
          lines: <EscPosReceiptLine>[
            EscPosReceiptLine(
              name: 'Rice Cooker 1.8L',
              quantityLabel: '1 pcs',
              unitPriceLabel: '45,000 MMK',
              lineTotalLabel: '45,000 MMK',
            ),
          ],
          subtotalLabel: '45,000 MMK',
          grandTotalLabel: '45,000 MMK',
          paymentMethodLabel: 'SPLIT',
          amountTenderedLabel: '50,000 MMK',
          splitPayments: <EscPosPaymentLine>[
            EscPosPaymentLine(methodLabel: 'CASH', amountLabel: '20,000 MMK'),
            EscPosPaymentLine(
              methodLabel: 'KBZPay',
              amountLabel: '30,000 MMK',
              referenceNo: 'KBZ-99887766',
            ),
          ],
          changeDueLabel: '5,000 MMK',
        ),
      );

      final decoded = utf8.decode(bytes, allowMalformed: true);
      expect(decoded, contains('Paid (CASH)'));
      expect(decoded, contains('20,000 MMK'));
      expect(decoded, contains('Paid (KBZPay)'));
      expect(decoded, contains('30,000 MMK'));
      expect(decoded, contains('Ref: KBZ-99887766'));
      expect(decoded, contains('Change'));
      expect(decoded, isNot(contains('Paid (SPLIT)')));
    });

    test('detects Myanmar Unicode and non-ASCII characters across all document fields', () {
      const asciiDoc = EscPosReceiptDocument(
        shopName: 'Duwun Star Shop',
        documentNumber: 'INV-001',
        issuedAtLabel: '2026-12-29 10:00',
        cashierName: 'Cashier 1',
        customerName: 'Walk-in',
        lines: <EscPosReceiptLine>[
          EscPosReceiptLine(
            name: 'Notebook A5',
            quantityLabel: '1 pcs',
            unitPriceLabel: '2,500 MMK',
            lineTotalLabel: '2,500 MMK',
          ),
        ],
        subtotalLabel: '2,500 MMK',
        grandTotalLabel: '2,500 MMK',
        paymentMethodLabel: 'CASH',
        amountTenderedLabel: '2,500 MMK',
      );
      expect(containsMyanmarOrNonAscii(asciiDoc), isFalse);
      expect(EscPosReceiptEncoder.containsMyanmarOrNonAscii(asciiDoc), isFalse);

      const myanmarItemDoc = EscPosReceiptDocument(
        shopName: 'Duwun Star Shop',
        documentNumber: 'INV-002',
        issuedAtLabel: '2026-12-29 10:05',
        cashierName: 'Cashier 1',
        customerName: 'Walk-in',
        lines: <EscPosReceiptLine>[
          EscPosReceiptLine(
            name: 'လက်ဖက်ခြောက် ၅၀၀ ဂရမ်',
            quantityLabel: '1 ထုပ်',
            unitPriceLabel: '8,500 MMK',
            lineTotalLabel: '8,500 MMK',
          ),
        ],
        subtotalLabel: '8,500 MMK',
        grandTotalLabel: '8,500 MMK',
        paymentMethodLabel: 'CASH',
        amountTenderedLabel: '10,000 MMK',
      );
      expect(containsMyanmarOrNonAscii(myanmarItemDoc), isTrue);

      const myanmarSplitDoc = EscPosReceiptDocument(
        shopName: 'Duwun Star Shop',
        documentNumber: 'INV-003',
        issuedAtLabel: '2026-12-29 10:10',
        cashierName: 'Cashier 1',
        customerName: 'Walk-in',
        lines: <EscPosReceiptLine>[],
        subtotalLabel: '5,000 MMK',
        grandTotalLabel: '5,000 MMK',
        paymentMethodLabel: 'CASH',
        amountTenderedLabel: '5,000 MMK',
        splitPayments: <EscPosPaymentLine>[
          EscPosPaymentLine(methodLabel: 'ငွေသား', amountLabel: '5,000 MMK'),
        ],
      );
      expect(EscPosReceiptEncoder.containsMyanmarOrNonAscii(myanmarSplitDoc), isTrue);
    });

    test('encodes 58mm test ticket cleanly within 32-column width', () {
      const encoder = EscPosReceiptEncoder(paperWidth: ThermalPaperWidth.mm58);
      final bytes = encoder.encodeTestTicket(
        shopName: 'Urban Cafe',
        printerLabel: '192.168.1.50:9100',
      );
      final decoded = utf8.decode(bytes, allowMalformed: true);
      expect(decoded, contains('VELA POS TEST PRINT'));
      expect(decoded, contains('58mm (32 cols)'));
      expect(decoded, contains('Urban Cafe'));
    });
  });

  group('EscPosBitmapRenderer', () {
    Uint8List buildSolidWhiteRgba(int widthPx, int heightPx) {
      final buffer = Uint8List(widthPx * heightPx * 4);
      buffer.fillRange(0, buffer.length, 255);
      return buffer;
    }

    void setPixel(
      Uint8List rgba,
      int widthPx,
      int x,
      int y, {
      required int r,
      required int g,
      required int b,
      int a = 255,
    }) {
      final offset = (y * widthPx + x) * 4;
      rgba[offset] = r;
      rgba[offset + 1] = g;
      rgba[offset + 2] = b;
      rgba[offset + 3] = a;
    }

    test('encodes GS v 0 header, ceiling width bytes, MSB bit-packing, drawer kick, and cut', () {
      // 10px wide -> widthBytes = (10 + 7) ~/ 8 = 2 bytes per row, 2 rows tall.
      const widthPx = 10;
      const heightPx = 2;
      final rgba = buildSolidWhiteRgba(widthPx, heightPx);

      // Row 0: black dots at x=0 (bit 7 -> 0x80), x=7 (bit 0 -> 0x01), x=8 (byte 1 bit 7 -> 0x80)
      setPixel(rgba, widthPx, 0, 0, r: 0, g: 0, b: 0);
      setPixel(rgba, widthPx, 7, 0, r: 20, g: 20, b: 20);
      setPixel(rgba, widthPx, 8, 0, r: 100, g: 100, b: 100);
      // Row 0: light gray pixel at x=9 (luma 200 >= threshold 160 -> white)
      setPixel(rgba, widthPx, 9, 0, r: 200, g: 200, b: 200);

      // Row 1: black pixel at x=1 (0x40), transparent pixel at x=2 (stays white)
      setPixel(rgba, widthPx, 1, 1, r: 0, g: 0, b: 0);
      setPixel(rgba, widthPx, 2, 1, r: 0, g: 0, b: 0, a: 0);

      final escPos = EscPosBitmapRenderer.encodeMonochromeRaster(
        widthPx: widthPx,
        heightPx: heightPx,
        rgbaBytes: rgba,
        luminanceThreshold: 160,
        openCashDrawer: true,
        cutPaper: true,
      );

      // Layout: ESC @ (2) + GS v 0 0 xL xH yL yH (8) + data (4) + feed (3) + drawer (5) + cut (4)
      expect(escPos.length, 2 + 8 + 4 + 3 + 5 + 4);
      expect(escPos.sublist(0, 2), EscPosReceiptEncoder.cmdInit);
      expect(escPos.sublist(2, 6), <int>[0x1D, 0x76, 0x30, 0x00]); // GS v 0 m=0
      expect(escPos.sublist(6, 10), <int>[2, 0, 2, 0]); // xL=2, xH=0, yL=2, yH=0
      expect(escPos.sublist(10, 14), <int>[0x81, 0x80, 0x40, 0x00]);
      expect(escPos.sublist(14, 17), <int>[0x0A, 0x0A, 0x0A]);
      expect(escPos.sublist(17, 22), EscPosReceiptEncoder.cmdOpenCashDrawer);
      expect(escPos.sublist(22, 26), EscPosReceiptEncoder.cmdPartialCut);
    });

    test('chunks tall rasters into <= 256px GS v 0 strips and respects cut/drawer flags', () {
      const widthPx = 16; // 2 bytes/row
      const heightPx = 300; // Strip 1 = 256 rows, Strip 2 = 44 rows
      final rgba = buildSolidWhiteRgba(widthPx, heightPx);
      setPixel(rgba, widthPx, 0, 0, r: 0, g: 0, b: 0);
      setPixel(rgba, widthPx, 15, 299, r: 0, g: 0, b: 0);

      final escPos = EscPosBitmapRenderer.encodeMonochromeRaster(
        widthPx: widthPx,
        heightPx: heightPx,
        rgbaBytes: rgba,
        openCashDrawer: false,
        cutPaper: false,
      );

      // Strip 1 starts at offset 2
      expect(escPos.sublist(2, 10), <int>[0x1D, 0x76, 0x30, 0x00, 2, 0, 0x00, 0x01]);
      expect(escPos[10], 0x80); // (0, 0) dot

      // Strip 2 starts right after Strip 1 header (8) + data (2 * 256 = 512)
      const strip2Offset = 2 + 8 + (2 * 256);
      expect(escPos.sublist(strip2Offset, strip2Offset + 8), <int>[
        0x1D,
        0x76,
        0x30,
        0x00,
        2,
        0,
        44,
        0,
      ]);
      // Last pixel (x=15, y=299) is last byte of strip 2, LSB (0x01)
      const lastDataByteIndex = strip2Offset + 8 + (2 * 44) - 1;
      expect(escPos[lastDataByteIndex], 0x01);

      // Ends with feed only (no drawer kick, no partial cut)
      expect(escPos.length, lastDataByteIndex + 1 + 3);
      expect(escPos.sublist(escPos.length - 3), <int>[0x0A, 0x0A, 0x0A]);
    });

    testWidgets('renderReceiptToEscPos rasterizes Myanmar + split-payment receipt to GS v 0', (
      WidgetTester tester,
    ) async {
      const renderer = EscPosBitmapRenderer();
      const doc = EscPosReceiptDocument(
        shopName: 'ဒူဝံကြယ် စတိုး (Duwun Star)',
        shopPhone: '09-400000001',
        shopAddress: 'ရန်ကုန်မြို့',
        documentNumber: 'OFF-POS-20261229-0009',
        isOfflineReceipt: true,
        issuedAtLabel: '2026-12-29 15:30',
        cashierName: 'မအေး',
        customerName: 'ဦးကျော်',
        lines: <EscPosReceiptLine>[
          EscPosReceiptLine(
            name: 'မြန်မာ လက်ဖက်ခြောက်',
            quantityLabel: '2 ထုပ်',
            unitPriceLabel: '6,000 MMK',
            lineTotalLabel: '12,000 MMK',
          ),
        ],
        subtotalLabel: '12,000 MMK',
        discountLabel: '1,000 MMK',
        grandTotalLabel: '11,000 MMK',
        paymentMethodLabel: 'SPLIT',
        amountTenderedLabel: '11,000 MMK',
        splitPayments: <EscPosPaymentLine>[
          EscPosPaymentLine(methodLabel: 'ငွေသား', amountLabel: '6,000 MMK'),
          EscPosPaymentLine(
            methodLabel: 'KBZPay',
            amountLabel: '5,000 MMK',
            referenceNo: 'TXN-88412',
          ),
        ],
        footerNote: 'ဝယ်ယူအားပေးမှုအတွက် ကျေးဇူးတင်ပါသည်။',
      );

      final bytes = await tester.runAsync(
        () => renderer.renderReceiptToEscPos(
          doc,
          paperWidth: ThermalPaperWidth.mm58,
          openCashDrawer: true,
          cutPaper: true,
        ),
      );

      expect(bytes, isNotNull);
      final output = bytes!;
      // Starts with ESC @ followed immediately by GS v 0 m=0 with xL=48 (384 / 8)
      expect(output.sublist(0, 2), EscPosReceiptEncoder.cmdInit);
      expect(output.sublist(2, 8), <int>[0x1D, 0x76, 0x30, 0x00, 48, 0]);
      // Contains actual black raster dots (not an all-white blank image)
      final rasterSection = output.sublist(10, output.length - 12);
      expect(rasterSection.any((byte) => byte != 0), isTrue);
      // Ends with cash drawer kick + partial cut
      expect(
        output.sublist(output.length - 9, output.length - 4),
        EscPosReceiptEncoder.cmdOpenCashDrawer,
      );
      expect(output.sublist(output.length - 4), EscPosReceiptEncoder.cmdPartialCut);
    });
  });

  group('ThermalPrinterTransport & Composite Routing', () {
    test('ThermalPrinterConfig defaults preferBitmapForMyanmar to true and supports copyWith', () {
      const config = ThermalPrinterConfig();
      expect(config.preferBitmapForMyanmar, isTrue);

      final updated = config.copyWith(preferBitmapForMyanmar: false, paperWidthMm: 58);
      expect(updated.preferBitmapForMyanmar, isFalse);
      expect(updated.paperWidthMm, 58);
    });

    test('CompositeThermalPrinterTransport routes LAN and Bluetooth separately', () async {
      final fakeLan = _FakeThermalTransport(label: 'LAN');
      final fakeBt = _FakeThermalTransport(
        label: 'BT',
        devices: const <BluetoothPrinterDevice>[
          BluetoothPrinterDevice(name: 'Xprinter XP-58', address: 'AA:BB:CC:DD:EE:01'),
        ],
      );
      final composite = CompositeThermalPrinterTransport(
        lanTransport: fakeLan,
        bluetoothTransport: fakeBt,
      );

      final payload = Uint8List.fromList(<int>[0x1B, 0x40, 0x0A]);
      const lanConfig = ThermalPrinterConfig(
        connectionType: ThermalPrinterConnectionType.lanTcp,
        host: '192.168.1.90',
        port: 9100,
      );
      const btConfig = ThermalPrinterConfig(
        connectionType: ThermalPrinterConnectionType.bluetooth,
        bluetoothAddress: 'AA:BB:CC:DD:EE:01',
        bluetoothName: 'Xprinter XP-58',
      );

      final lanRes = await composite.sendBytes(config: lanConfig, bytes: payload);
      expect(lanRes.ok, isTrue);
      expect(lanRes.message, contains('LAN'));
      expect(fakeLan.calls, hasLength(1));
      expect(fakeBt.calls, isEmpty);

      final btRes = await composite.sendBytes(config: btConfig, bytes: payload);
      expect(btRes.ok, isTrue);
      expect(btRes.message, contains('BT'));
      expect(fakeLan.calls, hasLength(1));
      expect(fakeBt.calls, hasLength(1));
      expect(fakeBt.lastBytes, payload);

      final devices = await composite.listPairedDevices();
      expect(devices, hasLength(1));
      expect(devices.single.name, 'Xprinter XP-58');
      expect(devices.single.address, 'AA:BB:CC:DD:EE:01');
    });

    test(
      'MethodChannelBluetoothPrinterTransport handles discovery, printBytes, and errors',
      () async {
        const channel = MethodChannel('com.duwunstar.velapos/bluetooth_printer_test');
        const transport = MethodChannelBluetoothPrinterTransport(channel: channel);
        final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

        // 1. MissingPluginException on unsupported platform
        messenger.setMockMethodCallHandler(channel, null);
        expect(await transport.listPairedDevices(), isEmpty);
        final unsupportedRes = await transport.sendBytes(
          config: const ThermalPrinterConfig(
            connectionType: ThermalPrinterConnectionType.bluetooth,
            bluetoothAddress: 'AA:BB:CC:DD:EE:02',
          ),
          bytes: Uint8List.fromList(<int>[0x1B, 0x40]),
        );
        expect(unsupportedRes.ok, isFalse);
        expect(unsupportedRes.message, contains('not supported'));

        // 2. Successful discovery & printBytes round-trip
        String? capturedAddress;
        Uint8List? capturedBytes;
        messenger.setMockMethodCallHandler(channel, (MethodCall call) async {
          if (call.method == 'listPairedDevices') {
            return <Map<String, Object?>>[
              <String, Object?>{
                'name': 'Rongta RP80',
                'address': '11:22:33:44:55:66',
                'isConnected': true,
              },
            ];
          }
          if (call.method == 'printBytes') {
            final args = call.arguments as Map<Object?, Object?>;
            capturedAddress = args['address'] as String?;
            capturedBytes = args['bytes'] as Uint8List?;
            return <String, Object?>{'ok': true, 'message': 'Printed to Rongta RP80.'};
          }
          return null;
        });

        final paired = await transport.listPairedDevices();
        expect(paired, const <BluetoothPrinterDevice>[
          BluetoothPrinterDevice(
            name: 'Rongta RP80',
            address: '11:22:33:44:55:66',
            isConnected: true,
          ),
        ]);

        final sampleBytes = Uint8List.fromList(<int>[0x1B, 0x40, 0x41, 0x0A]);
        final printRes = await transport.sendBytes(
          config: const ThermalPrinterConfig(
            connectionType: ThermalPrinterConnectionType.bluetooth,
            bluetoothAddress: '11:22:33:44:55:66',
            bluetoothName: 'Rongta RP80',
          ),
          bytes: sampleBytes,
        );
        expect(printRes.ok, isTrue);
        expect(printRes.message, 'Printed to Rongta RP80.');
        expect(capturedAddress, '11:22:33:44:55:66');
        expect(capturedBytes, sampleBytes);

        // 3. Permission denied PlatformException returns friendly ThermalPrintResult
        messenger.setMockMethodCallHandler(channel, (MethodCall call) async {
          throw PlatformException(code: 'BLUETOOTH_PERMISSION_DENIED');
        });
        final deniedRes = await transport.sendBytes(
          config: const ThermalPrinterConfig(
            connectionType: ThermalPrinterConnectionType.bluetooth,
            bluetoothAddress: '11:22:33:44:55:66',
          ),
          bytes: sampleBytes,
        );
        expect(deniedRes.ok, isFalse);
        expect(deniedRes.message.toLowerCase(), contains('permission'));

        messenger.setMockMethodCallHandler(channel, null);
      },
    );
  });

  group('Shared MoneyFormatter & Myanmar Search', () {
    test('normalizes Myanmar digits and formats MMK without floating point drift', () {
      expect(normalizeMyanmarDigits('၀၉-၂၅၀၀၀၀၀၀၁'), '09-250000001');
      expect(MoneyFormatter.formatMoney('125000', scale: 0, currency: 'MMK'), '125,000 MMK');
    });
  });
}
