import 'package:material_ui/material_ui.dart';

import 'app_tokens.dart';

extension AppThemeBuildContext on BuildContext {
  AppSemanticColors get appColors =>
      Theme.of(this).extension<AppSemanticColors>() ?? AppSemanticColors.light;
}

abstract final class AppTheme {
  static ThemeData light() => _buildTheme(Brightness.light, AppSemanticColors.light);

  static ThemeData dark() => _buildTheme(Brightness.dark, AppSemanticColors.dark);

  static ThemeData _buildTheme(Brightness brightness, AppSemanticColors colors) {
    final isDark = brightness == Brightness.dark;
    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: colors.primary,
      onPrimary: colors.onPrimary,
      secondary: colors.accent,
      onSecondary: isDark ? AppPalette.darkOnPrimary : Colors.white,
      error: colors.danger,
      onError: colors.onDanger,
      surface: colors.surface,
      onSurface: colors.textPrimary,
      surfaceContainerHighest: colors.surfaceSubtle,
      outline: colors.controlBorder,
      outlineVariant: colors.controlBorder,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: colors.canvas,
      extensions: <ThemeExtension<dynamic>>[colors],
      appBarTheme: AppBarTheme(
        backgroundColor: colors.surface,
        foregroundColor: colors.textPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: AppTypography.pageTitle(colors.textPrimary),
        shape: Border(bottom: BorderSide(color: colors.border, width: 1)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: colors.accentSoft,
        height: 80,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        iconTheme: WidgetStateProperty.resolveWith<IconThemeData>((states) {
          if (states.contains(WidgetState.selected)) {
            return IconThemeData(color: colors.accent, size: 24);
          }
          return IconThemeData(color: colors.textSecondary, size: 24);
        }),
        labelTextStyle: WidgetStateProperty.resolveWith<TextStyle>((states) {
          if (states.contains(WidgetState.selected)) {
            return AppTypography.label(colors.accent);
          }
          return AppTypography.caption(colors.textSecondary);
        }),
      ),
      dividerTheme: DividerThemeData(color: colors.border, thickness: 1, space: 1),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: colors.surface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.md,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.controlBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.controlBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.accent, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.danger),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.danger, width: 1.5),
        ),
        hintStyle: AppTypography.body(colors.textMuted),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.sheet)),
        ),
      ),
      textTheme: TextTheme(
        headlineMedium: AppTypography.displayHero(colors.textPrimary),
        headlineSmall: AppTypography.pageTitle(colors.textPrimary),
        titleLarge: AppTypography.pageTitle(colors.textPrimary),
        titleMedium: AppTypography.sectionTitle(colors.textPrimary),
        titleSmall: AppTypography.bodyStrong(colors.textPrimary),
        bodyLarge: AppTypography.bodyStrong(colors.textPrimary),
        bodyMedium: AppTypography.body(colors.textPrimary),
        labelLarge: AppTypography.label(colors.textPrimary),
        bodySmall: AppTypography.caption(colors.textSecondary),
      ),
    );
  }
}
