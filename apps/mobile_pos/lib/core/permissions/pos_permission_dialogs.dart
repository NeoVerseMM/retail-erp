import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

/// Requests Camera permission via [VelaPermissionService] with an opaque
/// Material 3 bilingual rationale dialog, and prompts to open OS App Settings
/// when permanently denied or restricted (without blocking manual barcode entry).
Future<VelaPermissionResult> requestPosCameraPermission(
  BuildContext context, {
  required VelaPermissionService permissionService,
  required bool isMy,
}) async {
  final result = await permissionService.request(
    VelaAppPermission.camera,
    showRationale: () async {
      if (!context.mounted) return false;
      return showVelaConfirmDialog(
        context: context,
        title: isMy ? 'ကင်မရာ အသုံးပြုခွင့် လိုအပ်ပါသည်' : 'Camera Access Required',
        message: isMy
            ? 'ကုန်ပစ္စည်း ဘားကုဒ်၊ SKU နှင့် Vela Member Pass QR ကုဒ်များကို စကန်ဖတ်ရန် ကင်မရာခွင့်ပြုချက် လိုအပ်ပါသည်။ ကုဒ်များကို ကိုယ်တိုင်လည်း ရိုက်ထည့်နိုင်ပါသည်။'
            : 'Vela POS uses the camera to scan product barcodes, SKUs, and Vela Member Pass QR codes. You can also enter codes manually at any time.',
        confirmLabel: isMy ? 'ဆက်လုပ်မည်' : 'Continue',
        cancelLabel: isMy ? 'ကိုယ်တိုင်ရိုက်ထည့်မည်' : 'Manual Entry',
        tone: VelaDialogTone.info,
        icon: Icons.camera_alt_outlined,
        isMyanmar: isMy,
      );
    },
  );

  if (result.needsAppSettings && context.mounted) {
    await showPosCameraSettingsDialog(context, permissionService: permissionService, isMy: isMy);
  }

  return result;
}

/// Shows the opaque Material 3 dialog guiding staff to OS App Settings when
/// camera permission is permanently denied or restricted.
Future<bool> showPosCameraSettingsDialog(
  BuildContext context, {
  required VelaPermissionService permissionService,
  required bool isMy,
}) async {
  final openSettings = await showVelaConfirmDialog(
    context: context,
    title: isMy ? 'ဆက်တင်တွင် ကင်မရာဖွင့်ပါ' : 'Enable Camera in Settings',
    message: isMy
        ? 'Vela POS အတွက် ကင်မရာခွင့်ပြုချက် ပိတ်ထားပါသည်။ စကန်ဖတ်ရန် App Settings တွင် ဖွင့်ပေးပါ သို့မဟုတ် ကိုယ်တိုင်/USB ဖြင့် ရိုက်ထည့်ပါ။'
        : 'Camera access is currently disabled for Vela POS. Open App Settings to enable camera scanning, or continue with manual/USB barcode entry.',
    confirmLabel: isMy ? 'App Settings ဖွင့်မည်' : 'Open App Settings',
    cancelLabel: isMy ? 'ကိုယ်တိုင်ရိုက်ထည့်မည်' : 'Manual Entry',
    tone: VelaDialogTone.warning,
    icon: Icons.settings_outlined,
    isMyanmar: isMy,
  );
  if (openSettings) {
    return permissionService.openSettings();
  }
  return false;
}

/// Requests Bluetooth Connect permission via [VelaPermissionService] with a
/// bilingual rationale dialog prior to listing paired thermal receipt printers.
Future<VelaPermissionResult> requestPosBluetoothPrinterPermission(
  BuildContext context, {
  required VelaPermissionService permissionService,
  required bool isMy,
}) async {
  final result = await permissionService.request(
    VelaAppPermission.bluetoothConnect,
    showRationale: () async {
      if (!context.mounted) return false;
      return showVelaConfirmDialog(
        context: context,
        title: isMy ? 'Bluetooth ပရင်တာ အသုံးပြုခွင့်' : 'Bluetooth Printer Access',
        message: isMy
            ? 'တွဲချိတ်ထားသော ESC/POS ဘောင်ချာပရင်တာများကို ရှာဖွေချိတ်ဆက်ရန် Bluetooth ခွင့်ပြုချက် လိုအပ်ပါသည်။'
            : 'Vela POS needs Bluetooth permission to discover and connect to your paired ESC/POS thermal receipt printers.',
        confirmLabel: isMy ? 'ခွင့်ပြုမည်' : 'Allow Bluetooth',
        cancelLabel: isMy ? 'မလုပ်သေးပါ' : 'Not Now',
        tone: VelaDialogTone.info,
        icon: Icons.bluetooth_searching_rounded,
        isMyanmar: isMy,
      );
    },
  );

  if (result.needsAppSettings && context.mounted) {
    final openSettings = await showVelaConfirmDialog(
      context: context,
      title: isMy ? 'ဆက်တင်တွင် Bluetooth ဖွင့်ပါ' : 'Enable Bluetooth in Settings',
      message: isMy
          ? 'Vela POS အတွက် Bluetooth ခွင့်ပြုချက် ပိတ်ထားပါသည်။ ဘောင်ချာပရင်တာ ချိတ်ဆက်ရန် App Settings တွင် ဖွင့်ပေးပါ။'
          : 'Bluetooth access is currently disabled for Vela POS. Open App Settings to allow connecting to paired thermal printers.',
      confirmLabel: isMy ? 'App Settings ဖွင့်မည်' : 'Open App Settings',
      cancelLabel: isMy ? 'မလုပ်တော့ပါ' : 'Cancel',
      tone: VelaDialogTone.warning,
      icon: Icons.settings_bluetooth_rounded,
      isMyanmar: isMy,
    );
    if (openSettings) {
      await permissionService.openSettings();
    }
  }

  return result;
}
