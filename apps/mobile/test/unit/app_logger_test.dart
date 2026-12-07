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

    test('recordCrash redacts standalone JWTs, passcodes, PINs, and phone numbers while preserving stack frames', () {
      AppLogEntry? reportedCrash;
      final logger = AppLogger(isReleaseMode: true, onCrash: (entry) => reportedCrash = entry);

      const rawJwt =
          'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjdS0xIiwicGhvbmUiOiIwOTQwMDAwMDAwMSJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
      final exception = StateError(
        'Portal crash for 09400000001 / +959 420 123 456 with invalid passcode 654321, '
        'pin="998877", jwt=$rawJwt and bare $rawJwt',
      );
      final stack = StackTrace.fromString(
        '#0 AuthController.portalLogin (package:retail_erp_mobile/auth.dart:102:15)\n'
        '#1 Context phone=+1-415-555-0199 passcode=\'112233\' at 2026-12-06T21:57:17.123456Z',
      );

      final recorded = logger.recordCrash(exception, stack, source: 'FLUTTER');
      expect(recorded, isNotNull);
      expect(reportedCrash, same(recorded));
      expect(logger.entries, hasLength(1));

      final entry = logger.entries.single;
      expect(entry.level, AppLogLevel.error);
      expect(entry.tag, 'FLUTTER');
      expect(entry.errorType, contains('StateError'));

      // Sensitive JWTs, passcodes, PINs, and phone numbers are scrubbed from both message & stack.
      for (final secret in <String>[
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
        'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
        '09400000001',
        '420 123 456',
        '654321',
        '998877',
        '415-555-0199',
        '112233',
      ]) {
        expect(entry.message, isNot(contains(secret)));
        expect(entry.errorDetail, isNot(contains(secret)));
      }

      // Stack trace file/line numbers and ISO timestamps remain intact for debugging.
      expect(entry.errorDetail, contains('package:retail_erp_mobile/auth.dart:102:15'));
      expect(entry.errorDetail, contains('2026-12-06T21:57:17.123456Z'));
    });

    test('tracks latestRequestId across recordRequestId and clears it on clear()', () {
      final logger = AppLogger(isReleaseMode: true);
      expect(logger.latestRequestId, isNull);

      logger.recordRequestId('req-release-001');
      expect(logger.latestRequestId, 'req-release-001');
      expect(logger.entries, isEmpty);

      logger.error(tag: 'HTTP', message: 'Gateway timeout', requestId: 'req-release-002');
      expect(logger.latestRequestId, 'req-release-002');

      logger.clear();
      expect(logger.entries, isEmpty);
      expect(logger.latestRequestId, isNull);
    });
  });
}
