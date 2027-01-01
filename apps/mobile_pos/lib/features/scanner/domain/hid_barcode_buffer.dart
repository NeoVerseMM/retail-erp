import 'package:vela_mobile_core/vela_mobile_core.dart';

/// Clock callback used by [HidBarcodeBuffer] to timestamp incoming HID keystrokes.
typedef HidClock = DateTime Function();

/// Pure, deterministic buffer that separates rapid USB / Bluetooth HID barcode
/// gun bursts from normal human typing.
///
/// HID barcode scanners emulate a hardware keyboard by emitting characters in
/// rapid succession (typically `2–35 ms` apart, with slightly wider jitter over
/// Bluetooth HID) followed by a terminator key (`Enter`, `NumpadEnter`, or
/// `Tab`).
///
/// This buffer:
/// - Appends characters arriving within [maxInterKeyInterval] of the previous
///   keystroke, or starts a fresh burst when an older partial buffer times out.
/// - Strips ASCII control characters (`0x00–0x1F`, `0x7F`) and Apple hardware
///   function-key private-use code points (`U+F700–U+F8FF`), trims leading and
///   trailing whitespace on finalization, and normalizes Myanmar Unicode digits
///   (`၀–၉` -> `0–9`) via [normalizeMyanmarDigits].
/// - Emits a barcode on [onTerminator] only when the cleaned payload length is
///   within `[minLength, maxLength]` and the terminator arrived within
///   `maxInterKeyInterval * 2` of the last buffered character, then resets the
///   active burst buffer.
class HidBarcodeBuffer {
  HidBarcodeBuffer({
    this.maxInterKeyInterval = defaultMaxInterKeyInterval,
    this.minLength = defaultMinLength,
    this.maxLength = defaultMaxLength,
    HidClock? clock,
  }) : assert(maxInterKeyInterval > Duration.zero, 'maxInterKeyInterval must be positive'),
       assert(minLength >= 1, 'minLength must be >= 1'),
       assert(maxLength >= minLength, 'maxLength must be >= minLength'),
       _clock = clock ?? DateTime.now;

  /// Default upper bound between consecutive HID characters (`55 ms`).
  ///
  /// Separates USB/Bluetooth HID bursts cleanly from human typing (`>= 80 ms`)
  /// while tolerating typical Bluetooth HID packet jitter.
  static const Duration defaultMaxInterKeyInterval = Duration(milliseconds: 55);

  /// Default minimum cleaned barcode length (`4` characters).
  static const int defaultMinLength = 4;

  /// Default maximum cleaned barcode length (`128` characters).
  static const int defaultMaxLength = 128;

  /// ASCII control characters (`0x00–0x1F`, `0x7F`) and Apple hardware
  /// function-key private-use code points (`U+F700–U+F8FF`) stripped from raw
  /// scanner streams.
  static final RegExp controlCharsPattern = RegExp(r'[\x00-\x1F\x7F\uF700-\uF8FF]+');

  /// Maximum allowed gap between consecutive characters in the same HID burst.
  final Duration maxInterKeyInterval;

  /// Minimum cleaned payload length required to emit a barcode.
  final int minLength;

  /// Maximum cleaned payload length allowed before rejecting an overlong burst.
  final int maxLength;

  final HidClock _clock;
  final StringBuffer _buffer = StringBuffer();

  DateTime? _burstStartedAt;
  DateTime? _lastKeyAt;
  bool _overflowed = false;
  Duration? _lastScanDuration;

  /// Number of sanitized characters currently held in the in-flight burst.
  int get bufferedLength => _buffer.length;

  /// Whether at least one character is currently buffered in an active burst.
  bool get hasBufferedInput => _buffer.isNotEmpty;

  /// Elapsed duration from the first buffered character to the terminator for
  /// the most recently accepted barcode burst, or `null` if none has completed
  /// since construction or [reset].
  Duration? get lastScanDuration => _lastScanDuration;

  /// Feeds a raw character (or small HID packet chunk) into the buffer.
  ///
  /// Non-printable control characters are stripped. If the gap since the last
  /// buffered character exceeds [maxInterKeyInterval], the stale buffer is
  /// discarded and a fresh burst starts with [char].
  void onCharacter(String char) {
    if (char.isEmpty) {
      return;
    }

    final String stripped = char.replaceAll(controlCharsPattern, '');
    if (stripped.isEmpty) {
      return;
    }

    final String normalized = normalizeMyanmarDigits(stripped);
    final DateTime now = _clock();
    final DateTime? previousKeyAt = _lastKeyAt;
    if (previousKeyAt != null) {
      final Duration elapsed = now.difference(previousKeyAt);
      if (elapsed.isNegative || elapsed > maxInterKeyInterval) {
        _clearActiveBurst();
      }
    }

    // Ignore leading whitespace at the start of a burst while preserving
    // internal spaces inside multi-word SKUs or JSON QR payloads.
    final String toAppend = _buffer.isEmpty ? normalized.trimLeft() : normalized;
    if (toAppend.isEmpty) {
      return;
    }

    _burstStartedAt ??= now;
    _lastKeyAt = now;
    if (_overflowed) {
      return;
    }

    if (_buffer.length + toAppend.length > maxLength) {
      _overflowed = true;
      return;
    }

    _buffer.write(toAppend);
  }

  /// Finalizes the active burst when a scanner terminator (`Enter`,
  /// `NumpadEnter`, or `Tab`) is received.
  ///
  /// Returns the cleaned, Myanmar-digit-normalized barcode string if:
  /// 1. The burst has not exceeded [maxLength],
  /// 2. The gap between the last buffered character and this terminator is
  ///    within `maxInterKeyInterval * 2`, and
  /// 3. The cleaned payload length is between [minLength] and [maxLength].
  ///
  /// Always clears the active burst buffer before returning.
  String? onTerminator() {
    final DateTime now = _clock();
    final DateTime? lastKeyAt = _lastKeyAt;
    final DateTime? burstStartedAt = _burstStartedAt;
    final bool overflowed = _overflowed;
    final String raw = _buffer.toString();

    _clearActiveBurst();

    if (overflowed || lastKeyAt == null || raw.isEmpty) {
      return null;
    }

    final Duration terminatorGap = now.difference(lastKeyAt);
    final Duration maxTerminatorGap = maxInterKeyInterval * 2;
    if (terminatorGap.isNegative || terminatorGap > maxTerminatorGap) {
      return null;
    }

    final String cleaned = normalizeMyanmarDigits(raw.replaceAll(controlCharsPattern, '')).trim();

    if (cleaned.length < minLength || cleaned.length > maxLength) {
      return null;
    }

    final Duration duration = burstStartedAt != null
        ? now.difference(burstStartedAt)
        : Duration.zero;
    _lastScanDuration = duration.isNegative ? Duration.zero : duration;
    return cleaned;
  }

  /// Clears any in-flight characters and resets timing state.
  void reset() {
    _clearActiveBurst();
    _lastScanDuration = null;
  }

  void _clearActiveBurst() {
    _buffer.clear();
    _burstStartedAt = null;
    _lastKeyAt = null;
    _overflowed = false;
  }
}
