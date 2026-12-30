import 'package:material_ui/material_ui.dart';

import '../preferences/preferences_models.dart';
import 'app_motion.dart';
import 'app_tokens.dart';

extension AppThemeBuildContext on BuildContext {
  AppSemanticColors get appColors =>
      Theme.of(this).extension<AppSemanticColors>() ?? AppSemanticColors.light;

  bool get isHighContrast => appColors.isHighContrast || MediaQuery.highContrastOf(this);

  bool get isMyanmarLocale => Localizations.maybeLocaleOf(this)?.languageCode == 'my';
}

abstract final class AppTheme {
  static ThemeData light({AppLocaleCode locale = AppLocaleCode.en}) =>
      _buildTheme(Brightness.light, AppSemanticColors.light, locale: locale);

  static ThemeData dark({AppLocaleCode locale = AppLocaleCode.en}) =>
      _buildTheme(Brightness.dark, AppSemanticColors.dark, locale: locale);

  static ThemeData highContrastLight({AppLocaleCode locale = AppLocaleCode.en}) => _buildTheme(
    Brightness.light,
    AppSemanticColors.highContrastLight,
    locale: locale,
    highContrast: true,
  );

  static ThemeData highContrastDark({AppLocaleCode locale = AppLocaleCode.en}) => _buildTheme(
    Brightness.dark,
    AppSemanticColors.highContrastDark,
    locale: locale,
    highContrast: true,
  );

  static ThemeData _buildTheme(
    Brightness brightness,
    AppSemanticColors colors, {
    AppLocaleCode locale = AppLocaleCode.en,
    bool highContrast = false,
  }) {
    final isDark = brightness == Brightness.dark;
    final isMyanmar = locale == AppLocaleCode.my;
    final isHighContrast = highContrast || colors.isHighContrast;
    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: colors.primary,
      onPrimary: colors.onPrimary,
      secondary: colors.accent,
      onSecondary: isDark ? colors.canvas : colors.onPrimary,
      error: colors.dangerSolid,
      onError: colors.onDanger,
      surface: colors.surface,
      onSurface: colors.textPrimary,
      surfaceContainerHighest: colors.surfaceSubtle,
      outline: colors.controlBorder,
      outlineVariant: colors.border,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      fontFamily: AppTypography.latinFontFamily,
      fontFamilyFallback: AppTypography.myanmarFontFallback,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: <TargetPlatform, PageTransitionsBuilder>{
          TargetPlatform.iOS: AppPageTransitionsBuilder(),
          TargetPlatform.android: AppPageTransitionsBuilder(),
          TargetPlatform.macOS: AppPageTransitionsBuilder(),
        },
      ),
      colorScheme: colorScheme,
      scaffoldBackgroundColor: colors.canvas,
      extensions: <ThemeExtension<dynamic>>[colors],
      cardTheme: CardThemeData(
        color: colors.surface,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.card),
          side: isHighContrast
              ? BorderSide(color: colors.controlBorder, width: 1)
              : BorderSide.none,
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: colors.canvas,
        foregroundColor: colors.textPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        titleSpacing: AppSpacing.lg,
        titleTextStyle: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMyanmar),
        shape: isHighContrast
            ? Border(bottom: BorderSide(color: colors.controlBorder, width: 1))
            : null,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: colors.surface,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        indicatorColor: colors.accentSoft,
        indicatorShape: AppRadius.pillShape,
        height: isMyanmar ? 76 : 68,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        labelPadding: const EdgeInsets.fromLTRB(2, 4, 2, 0),
        iconTheme: WidgetStateProperty.resolveWith<IconThemeData>((states) {
          if (states.contains(WidgetState.selected)) {
            return IconThemeData(color: colors.accent, size: 22);
          }
          return IconThemeData(color: colors.textMuted, size: 22);
        }),
        labelTextStyle: WidgetStateProperty.resolveWith<TextStyle>((states) {
          if (states.contains(WidgetState.selected)) {
            return AppTypography.navigationLabel(
              colors.accent,
              myanmar: isMyanmar,
            ).copyWith(fontWeight: FontWeight.w600);
          }
          return AppTypography.navigationLabel(colors.textMuted, myanmar: isMyanmar);
        }),
      ),
      navigationRailTheme: NavigationRailThemeData(
        backgroundColor: colors.surface,
        elevation: 0,
        indicatorColor: colors.accentSoft,
        indicatorShape: AppRadius.pillShape,
        labelType: NavigationRailLabelType.all,
        selectedIconTheme: IconThemeData(color: colors.accent, size: 22),
        unselectedIconTheme: IconThemeData(color: colors.textMuted, size: 22),
        selectedLabelTextStyle: AppTypography.navigationLabel(
          colors.accent,
          myanmar: isMyanmar,
        ).copyWith(fontWeight: FontWeight.w600),
        unselectedLabelTextStyle: AppTypography.navigationLabel(
          colors.textMuted,
          myanmar: isMyanmar,
        ),
      ),
      chipTheme: ChipThemeData(
        brightness: brightness,
        color: WidgetStateProperty.resolveWith<Color?>((states) {
          if (states.contains(WidgetState.selected)) {
            return colors.accentSoft;
          }
          return colors.surface;
        }),
        backgroundColor: colors.surface,
        selectedColor: colors.accentSoft,
        secondarySelectedColor: colors.accentSoft,
        checkmarkColor: colors.accent,
        deleteIconColor: colors.textSecondary,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        labelPadding: const EdgeInsets.symmetric(horizontal: 4),
        shape: AppRadius.pillShape,
        side: WidgetStateBorderSide.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return BorderSide(color: colors.accent, width: 1.5);
          }
          return BorderSide(color: isHighContrast ? colors.controlBorder : colors.border, width: 1);
        }),
        labelStyle: AppTypography.label(colors.textPrimary, myanmar: isMyanmar).copyWith(
          color: WidgetStateColor.resolveWith((states) {
            if (states.contains(WidgetState.selected)) {
              return colors.accent;
            }
            return colors.textSecondary;
          }),
        ),
        secondaryLabelStyle: AppTypography.label(colors.accent, myanmar: isMyanmar),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          backgroundColor: WidgetStateProperty.resolveWith<Color?>((states) {
            if (states.contains(WidgetState.selected)) {
              return isDark ? AppPalette.darkSegmentSelectedBg : AppPalette.lightSegmentSelectedBg;
            }
            return colors.surfaceSubtle;
          }),
          foregroundColor: WidgetStateProperty.resolveWith<Color?>((states) {
            if (states.contains(WidgetState.selected)) {
              return colors.textPrimary;
            }
            return colors.textSecondary;
          }),
          side: const WidgetStatePropertyAll(BorderSide.none),
          shape: const WidgetStatePropertyAll(AppRadius.pillShape),
          textStyle: WidgetStateProperty.resolveWith<TextStyle>((states) {
            final fg = states.contains(WidgetState.selected)
                ? colors.textPrimary
                : colors.textSecondary;
            return AppTypography.label(fg, myanmar: isMyanmar);
          }),
        ),
      ),
      dividerTheme: DividerThemeData(color: colors.border, thickness: 1, space: 1),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: colors.surface,
        constraints: const BoxConstraints(minHeight: 52),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        prefixIconConstraints: const BoxConstraints(
          minWidth: 44,
          minHeight: AppTouchTarget.minSize,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: isHighContrast
              ? BorderSide(color: colors.controlBorder, width: 1)
              : BorderSide(color: colors.border, width: 1),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: isHighContrast
              ? BorderSide(color: colors.controlBorder, width: 1)
              : BorderSide(color: colors.border, width: 1),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.accent, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.danger, width: 1),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.danger, width: 1.5),
        ),
        hintStyle: AppTypography.body(colors.textMuted, myanmar: isMyanmar),
        helperStyle: AppTypography.helperText(colors.textMuted, myanmar: isMyanmar),
        errorStyle: AppTypography.helperText(colors.danger, myanmar: isMyanmar),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: colors.surfaceElevated,
        modalBackgroundColor: colors.surfaceElevated,
        modalBarrierColor: isDark ? AppPalette.darkScrim : AppPalette.lightScrim,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        modalElevation: 0,
        clipBehavior: Clip.antiAlias,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.sheet)),
        ),
      ),
      tooltipTheme: TooltipThemeData(
        decoration: BoxDecoration(
          color: colors.textPrimary,
          borderRadius: BorderRadius.circular(AppRadius.sm),
        ),
        textStyle: AppTypography.caption(colors.surface, myanmar: isMyanmar),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: colors.surface,
        elevation: 8,
        shadowColor: isDark ? const Color(0x99000000) : const Color(0x26111625),
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.dialog),
          side: isHighContrast
              ? BorderSide(color: colors.controlBorder, width: 1)
              : BorderSide.none,
        ),
      ),
      drawerTheme: DrawerThemeData(
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadiusDirectional.horizontal(end: Radius.circular(AppRadius.dialog)),
        ),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: colors.surfaceElevated,
        elevation: 8,
        shadowColor: isDark ? const Color(0x99000000) : const Color(0x26111625),
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.card),
          side: BorderSide(color: isHighContrast ? colors.controlBorder : colors.border),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        elevation: 6,
        backgroundColor: colors.surfaceElevated,
        contentTextStyle: AppTypography.body(colors.textPrimary, myanmar: isMyanmar),
        actionTextColor: colors.accent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.card),
          side: BorderSide(color: isHighContrast ? colors.controlBorder : colors.border),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(shape: AppRadius.circleShape),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: colors.primary,
        foregroundColor: colors.onPrimary,
        elevation: 2,
        shape: AppRadius.pillShape,
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: colors.accent,
        linearTrackColor: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
      checkboxTheme: CheckboxThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.checkbox)),
        side: BorderSide(color: colors.controlBorder, width: 1.5),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith<Color?>((states) {
          if (states.contains(WidgetState.selected)) {
            return colors.onPrimary;
          }
          return colors.textSecondary;
        }),
        trackColor: WidgetStateProperty.resolveWith<Color?>((states) {
          if (states.contains(WidgetState.selected)) {
            return colors.primary;
          }
          return colors.surfaceSubtle;
        }),
        trackOutlineColor: WidgetStateProperty.resolveWith<Color?>((states) {
          if (states.contains(WidgetState.selected)) {
            return Colors.transparent;
          }
          return colors.controlBorder;
        }),
      ),
      textTheme: TextTheme(
        headlineMedium: AppTypography.displayHero(colors.textPrimary, myanmar: isMyanmar),
        headlineSmall: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
        titleLarge: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
        titleMedium: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMyanmar),
        titleSmall: AppTypography.subsectionTitle(colors.textPrimary, myanmar: isMyanmar),
        bodyLarge: AppTypography.bodyLarge(colors.textPrimary, myanmar: isMyanmar),
        bodyMedium: AppTypography.body(colors.textPrimary, myanmar: isMyanmar),
        bodySmall: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
        labelLarge: AppTypography.buttonLabel(colors.textPrimary, myanmar: isMyanmar),
        labelMedium: AppTypography.label(colors.textPrimary, myanmar: isMyanmar),
        labelSmall: AppTypography.helperText(colors.textMuted, myanmar: isMyanmar),
      ),
    );
  }
}
