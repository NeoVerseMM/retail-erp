/// Bilingual and Myanmar Unicode search utilities matching backend search equivalence
/// (`packages/shared-utils/src/bilingual.ts`).
const String _myanmarZero = '\u1040'; // ၀ (Myanmar digit zero)
const String _myanmarWa = '\u101d'; // ဝ (Myanmar letter wa)
const String _dotThenAsat = '\u1037\u103a'; // င့် (NFC canonical diacritic order)
const String _asatThenDot = '\u103a\u1037'; // င့် (keyboard/non-NFC diacritic order)
const int _maxPositionalWaVariants = 3;
const int _myanmarDigitZeroCodeUnit = 0x1040;
const int _myanmarDigitNineCodeUnit = 0x1049;
const int _asciiDigitZeroCodeUnit = 0x30;

/// Converts Unicode Myanmar digits `U+1040..U+1049` (`၀`–`၉`) to ASCII
/// `'0'..'9'`, preserving all other characters unchanged.
String normalizeMyanmarDigits(String input) {
  if (input.isEmpty) {
    return input;
  }
  StringBuffer? buffer;
  for (var i = 0; i < input.length; i++) {
    final unit = input.codeUnitAt(i);
    if (unit >= _myanmarDigitZeroCodeUnit && unit <= _myanmarDigitNineCodeUnit) {
      buffer ??= StringBuffer(input.substring(0, i));
      buffer.writeCharCode(_asciiDigitZeroCodeUnit + (unit - _myanmarDigitZeroCodeUnit));
    } else if (buffer != null) {
      buffer.writeCharCode(unit);
    }
  }
  return buffer == null ? input : buffer.toString();
}

/// Trims outer whitespace while preserving user-entered Myanmar characters.
String normalizeBilingualText(String value) => value.trim();

/// Normalizes optional bilingual text, collapsing empty/blank values to `null`.
String? normalizeOptionalBilingualText(String? value) {
  if (value == null) return null;
  final trimmed = value.trim();
  return trimmed.isEmpty ? null : trimmed;
}

/// Canonicalizes Myanmar Unicode text for case-insensitive local search matching:
/// - `၀` (`U+1040`) <-> `ဝ` (`U+101D`)
/// - `င့်` (`U+1037 U+103A`) <-> `င့်` (`U+103A U+1037`)
String normalizeMyanmarSearchText(String value) {
  return value
      .trim()
      .toLowerCase()
      .replaceAll(_myanmarZero, _myanmarWa)
      .replaceAll(_asatThenDot, _dotThenAsat);
}

/// Returns `true` when [query] is blank or matches any non-null entry in [candidates]
/// under ASCII case-insensitivity and Myanmar `၀`/`ဝ` & `င့်`/`င့်` equivalence.
bool buildMyanmarSearchMatch(String query, Iterable<String?> candidates) {
  final normalizedQuery = normalizeMyanmarSearchText(query);
  if (normalizedQuery.isEmpty) {
    return true;
  }
  for (final candidate in candidates) {
    if (candidate == null || candidate.isEmpty) {
      continue;
    }
    if (normalizeMyanmarSearchText(candidate).contains(normalizedQuery)) {
      return true;
    }
  }
  return false;
}

/// Generates normalized query variants matching `packages/shared-utils/src/bilingual.ts`
/// for `၀` <-> `ဝ` and `င့်` <-> `င့်`.
List<String> buildMyanmarSearchVariants(String query) {
  final trimmed = query.trim();
  if (trimmed.isEmpty) {
    return const <String>[];
  }

  final variants = <String>{};
  for (final waVariant in _expandWaZeroVariants(trimmed)) {
    variants.addAll(_expandAukmyitAsatVariants(waVariant));
  }
  return variants.toList(growable: false);
}

List<String> _expandWaZeroVariants(String text) {
  final positions = <int>[];
  for (var i = 0; i < text.length; i++) {
    final ch = text[i];
    if (ch == _myanmarZero || ch == _myanmarWa) {
      positions.add(i);
    }
  }
  if (positions.isEmpty) {
    return <String>[text];
  }

  final variants = <String>{
    text,
    text.replaceAll(_myanmarZero, _myanmarWa),
    text.replaceAll(_myanmarWa, _myanmarZero),
  };

  if (positions.length <= _maxPositionalWaVariants) {
    final chars = text.split('');
    final total = 1 << positions.length;
    for (var mask = 0; mask < total; mask++) {
      for (var bit = 0; bit < positions.length; bit++) {
        final idx = positions[bit];
        chars[idx] = (mask & (1 << bit)) != 0 ? _myanmarZero : _myanmarWa;
      }
      variants.add(chars.join());
    }
  }

  return variants.toList(growable: false);
}

List<String> _expandAukmyitAsatVariants(String text) {
  final hasDotAsat = text.contains(_dotThenAsat);
  final hasAsatDot = text.contains(_asatThenDot);
  if (!hasDotAsat && !hasAsatDot) {
    return <String>[text];
  }
  return <String>{
    text,
    text.replaceAll(_asatThenDot, _dotThenAsat),
    text.replaceAll(_dotThenAsat, _asatThenDot),
  }.toList(growable: false);
}
