# Vela Brand & Store Icon Kit (`Vela` & `Vela POS`)

Production-ready layered SVGs and store PNG exports engineered to match **Apple HIG (iOS 26+ Liquid Glass / Icon Composer)** and **Google Play / Android 15–16 Adaptive & Monochrome Icons**.

## Directory Map

```text
assets/branding/vela/
├── vela/                           # Customer Rewards & Multi-Shop Wallet App ("Vela")
│   ├── icon-composer/
│   │   ├── bg-light.svg            # Layer 0 — Default (Light) Ice Mist gradient (1024×1024)
│   │   ├── bg-dark.svg             # Layer 0 — Dark Mode obsidian plate (1024×1024)
│   │   ├── fg-star.svg             # Layer 1 — Crisp Royal Indigo 4-point Vela Star (60.5% safe zone)
│   │   ├── fg-core-gem.svg         # Layer 2 — Warm Gold 4-point loyalty spark core
│   │   ├── mono-silhouette.svg     # Mono/Clear/Tinted — Star with diamond cutout
│   │   └── composite-light-1024.svg
│   └── store/
│       ├── app-store-1024.png      # Apple App Store 1024×1024 opaque RGB PNG (no alpha)
│       └── play-store-512.png      # Google Play Console 512×512 opaque RGB PNG (< 1 MB)
└── vela-pos/                       # Staff & Offline POS App ("Vela POS")
    ├── icon-composer/
    │   ├── bg-light.svg            # Layer 0 — Default Royal→Midnight Indigo gradient
    │   ├── bg-dark.svg             # Layer 0 — Dark Mode obsidian plate
    │   ├── fg-star.svg             # Layer 1 — Crisp White-Ice 4-point Vela Star (1:1 geometry match)
    │   ├── fg-core-tiles.svg       # Layer 2 — Sky-Cyan 2×2 POS register tile grid
    │   ├── mono-silhouette.svg     # Mono/Clear/Tinted — Star with 2×2 grid cutout
    │   └── composite-light-1024.svg
    └── store/
        ├── app-store-1024.png      # Apple App Store 1024×1024 opaque RGB PNG (no alpha)
        └── play-store-512.png      # Google Play Console 512×512 opaque RGB PNG (< 1 MB)
```

## Building Native iOS 26 `.icon` Bundles with Apple Icon Composer

Because iOS 26 dynamically renders **Liquid Glass** refraction, specular highlights, and translucency across all **6 appearances** (`Default`, `Dark`, `Clear Light`, `Clear Dark`, `Tinted Light`, `Tinted Dark`), import the clean sharp-edged SVGs rather than flattened PNGs:

1. Open **Icon Composer** (bundled with Xcode 26+ or downloaded from Apple Developer).
2. Create a new icon bundle (`AppIcon.icon`) for `Vela` (or `Vela POS`):
   - **Background:** Configure the matching gradient directly in Icon Composer (or drop `bg-light.svg` for Default and `bg-dark.svg` for Dark).
   - **Foreground Layer 1:** Drag in `fg-star.svg`. Enable **Liquid Glass** material, crisp specular highlight, and subtle translucency.
   - **Foreground Layer 2:** Drag in `fg-core-gem.svg` (`Vela`) or `fg-core-tiles.svg` (`Vela POS`). Elevate slightly above Layer 1.
3. Annotate **Default**, **Dark**, and **Mono** variants (optionally verify with `mono-silhouette.svg` so the distinct diamond vs. 2×2 tile core stays sharp in Clear Light, Clear Dark, and Tinted modes).
4. Export `AppIcon.icon` into `apps/mobile/ios/Runner/` (or drag into Xcode project alongside `Assets.xcassets/AppIcon.appiconset` legacy fallback).

## Safe-Zone Guarantee

All foreground star tips sit at `R = 310px` from `(512, 512)` (`60.55%` diameter), staying strictly inside:
- **Android 15/16 Adaptive Safe Circle:** `66 / 108 dp` (`61.11%`)
- **Apple iOS 26 Squircle & Specular Rim Safe Zone**
