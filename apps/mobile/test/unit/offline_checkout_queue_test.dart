import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/offline/offline_checkout_queue.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  group('OfflineCheckoutQueue', () {
    setUp(() {
      SharedPreferences.setMockInitialValues(<String, Object>{});
    });

    test('isolates queues strictly by tenantId and userId and prevents duplicate keys', () async {
      final queue = OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance);

      final first = await queue.enqueue(
        tenantId: 'tenant-a',
        userId: 'user-1',
        branchId: 'branch-1',
        customerId: 'cust-1',
        customerName: 'Walk-in',
        estimatedTotal: '15000',
        idempotencyKey: 'key-1',
        items: const [
          QueuedCheckoutLine(
            productId: 'prod-1',
            productName: 'LED Bulb 9W',
            unitId: 'unit-pcs',
            quantity: '3',
          ),
        ],
        payments: const [QueuedCheckoutPayment(paymentMethod: 'CASH', amount: '15000')],
      );

      // Duplicate key should not create a second entry.
      await queue.enqueue(
        tenantId: 'tenant-a',
        userId: 'user-1',
        branchId: 'branch-1',
        customerId: 'cust-1',
        customerName: 'Walk-in',
        estimatedTotal: '15000',
        idempotencyKey: first.idempotencyKey,
        items: first.items,
        payments: first.payments,
      );

      // Tenant B must not see Tenant A's queued checkout.
      expect(await queue.loadAll(tenantId: 'tenant-b', userId: 'user-1'), isEmpty);
      expect(await queue.loadAll(tenantId: 'tenant-a', userId: 'user-2'), isEmpty);

      final loadedA = await queue.loadAll(tenantId: 'tenant-a', userId: 'user-1');
      expect(loadedA, hasLength(1));
      expect(loadedA.first.idempotencyKey, 'key-1');
      expect(loadedA.first.toCheckoutPayload()['channel'], 'POS');
    });

    test('tracks retry failures, removes items, and clears all queues on logout', () async {
      final queue = OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance);

      await queue.enqueue(
        tenantId: 'tenant-a',
        userId: 'user-1',
        branchId: 'branch-1',
        customerId: 'cust-1',
        customerName: 'Aung Electronics',
        estimatedTotal: '24000',
        idempotencyKey: 'key-2',
        items: const [
          QueuedCheckoutLine(
            productId: 'prod-2',
            productName: 'Wire 2.5mm',
            unitId: 'unit-mtr',
            quantity: '2.5',
          ),
        ],
        payments: const [QueuedCheckoutPayment(paymentMethod: 'CASH', amount: '24000')],
      );

      await queue.enqueue(
        tenantId: 'tenant-b',
        userId: 'user-9',
        branchId: 'branch-9',
        customerId: 'cust-9',
        customerName: 'B Shop',
        estimatedTotal: '5000',
        idempotencyKey: 'key-9',
        items: const [],
        payments: const [],
      );

      final updated = await queue.markAttemptFailed(
        tenantId: 'tenant-a',
        userId: 'user-1',
        idempotencyKey: 'key-2',
        errorMessage: 'Connection timeout',
      );
      expect(updated.single.retryCount, 1);
      expect(updated.single.lastError, 'Connection timeout');

      await queue.clearAll();
      expect(await queue.loadAll(tenantId: 'tenant-a', userId: 'user-1'), isEmpty);
      expect(await queue.loadAll(tenantId: 'tenant-b', userId: 'user-9'), isEmpty);
    });
  });
}
