import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/logging/app_logger.dart';

void main() {
  group('AppLogger & secret redaction', () {
    test('caps entries cleanly at maxEntries (default 200) keeping newest records', () {
      final logger = AppLogger();
      expect(logger.maxEntries, 200);

      for (var i = 1; i <= 215; i++) {
        logger.info(tag: 'TEST', message: 'Event #$i');
      }

      expect(logger.entries, hasLength(200));
      expect(logger.entries.first.message, 'Event #16');
      expect(logger.entries.last.message, 'Event #215');
    });

    test('notifies ChangeNotifier listeners and clears entries', () {
      final logger = AppLogger(maxEntries: 50);
      var notifications = 0;
      logger.addListener(() => notifications++);

      logger.debug(tag: 'HTTP', message: '-> GET /api/v1/health');
      expect(notifications, 1);
      expect(logger.entries, hasLength(1));

      logger.clear();
      expect(notifications, 2);
      expect(logger.entries, isEmpty);
    });

    test('redacts sensitive credentials, tokens, cookies, and query params', () {
      final logger = AppLogger();

      final rawUrl = sanitizeUriForLog(
        Uri.parse(
          'http://192.168.100.43:4000/api/v1/auth/portal/login?phone=099988877&passcode=123456&accessToken=jwt-secret&refresh_token=ref-secret&apiKey=key-123&ok=yes',
        ),
      );

      logger.error(
        tag: 'HTTP',
        message: 'Login debug Authorization: Bearer eyJhbGciOi.payload.sig',
        method: 'POST',
        url: rawUrl,
        errorType: 'DioException',
        errorDetail: '{"password":"my-password","passcode":"654321","refreshToken":"rt-99","access_token":"at-88","cookie":"sid=xyz","secret":"s3cr3t","api_key":"ak-7"}',
      );

      final entry = logger.entries.single;
      expect(entry.message, isNot(contains('eyJhbGciOi')));
      expect(entry.message, contains('Authorization: [REDACTED]'));
      expect(entry.url, isNot(contains('123456')));
      expect(entry.url, isNot(contains('jwt-secret')));
      expect(entry.url, isNot(contains('ref-secret')));
      expect(entry.url, isNot(contains('key-123')));
      expect(entry.url, contains('ok=yes'));
      expect(entry.url, contains('passcode=[REDACTED]'));
      expect(entry.errorDetail, isNot(contains('my-password')));
      expect(entry.errorDetail, isNot(contains('654321')));
      expect(entry.errorDetail, isNot(contains('rt-99')));
      expect(entry.errorDetail, isNot(contains('at-88')));
      expect(entry.errorDetail, isNot(contains('sid=xyz')));
      expect(entry.errorDetail, isNot(contains('s3cr3t')));
      expect(entry.errorDetail, isNot(contains('ak-7')));

      final exported = logger.exportPlainText(activeServerUrl: 'http://192.168.100.43:4000');
      expect(exported, contains('Active Server URL: http://192.168.100.43:4000'));
      expect(exported, contains('[ERROR] [HTTP]'));
      expect(exported, isNot(contains('my-password')));
      expect(exported, isNot(contains('eyJhbGciOi')));
    });

    test('preserves harmless non-secret wording such as token expired', () {
      expect(sanitizeLogText('Access token expired on retry'), 'Access token expired on retry');
      expect(
        sanitizeLogText('Bearer top.secret.jwt header rejected'),
        'Bearer [REDACTED] header rejected',
      );
    });
  });
}
