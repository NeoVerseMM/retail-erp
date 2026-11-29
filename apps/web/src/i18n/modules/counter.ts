import type { Messages } from "./messages";

export const counterEn = {
  manualTerminalDefaultName: "Counter Tablet",
  loadRosterFailed: "Unable to load counter staff roster.",
  manualFieldsRequired: "Domain code, terminal UUID, and device token are required.",
  invalidTerminalCredentials: "Invalid or revoked terminal registration credentials.",
  defaultTerminalName: "Counter Terminal",
  defaultBranchName: "Main Shop",
  defaultDrawerName: "Counter Drawer",
  verifyTerminalFailed: "Failed to verify counter terminal.",
  invalidPin: "Invalid counter PIN.",
  terminalHeaderMeta: "{terminalName} · {cashDrawerName}",
  terminalLabelField: "Terminal Label",
  terminalLabelPlaceholder: "Counter Tablet #1",
  terminalIdLabel: "Terminal ID (UUID)",
  terminalIdPlaceholder: "0193...",
  deviceTokenLabel: "Device Token",
  deviceTokenPlaceholder: "Paste one-time registration token...",
  pinEnteredAriaLabel: "Entered {count} PIN digits",
  footerBrand: "{brandTitle} · {badgeLabel}",
} as const;

export type CounterMessages = Messages<typeof counterEn>;

export const counterMy: CounterMessages = {
  manualTerminalDefaultName: "ကောင်တာတက်ဘလက်",
  loadRosterFailed: "ကောင်တာဝန်ထမ်းစာရင်းကို ဖတ်ရှု၍မရပါ။",
  manualFieldsRequired: "ဆိုင်ကုဒ် (Domain Code)၊ Terminal UUID နှင့် Device Token တို့ လိုအပ်ပါသည်။",
  invalidTerminalCredentials: "ကောင်တာစက် မှတ်ပုံတင်အချက်အလက် မှားယွင်းနေပါသည် သို့မဟုတ် ပယ်ဖျက်ပြီးဖြစ်ပါသည်။",
  defaultTerminalName: "ကောင်တာစက်",
  defaultBranchName: "ပင်မဆိုင်",
  defaultDrawerName: "ကောင်တာငွေအံဆွဲ",
  verifyTerminalFailed: "ကောင်တာစက် အတည်ပြု၍မရပါ။",
  invalidPin: "ကောင်တာ PIN မှားယွင်းနေပါသည်။",
  terminalHeaderMeta: "{terminalName} · {cashDrawerName}",
  terminalLabelField: "ကောင်တာစက် အမည်",
  terminalLabelPlaceholder: "ကောင်တာတက်ဘလက် #၁",
  terminalIdLabel: "Terminal ID (UUID)",
  terminalIdPlaceholder: "0193...",
  deviceTokenLabel: "စက်လုံခြုံရေးတိုကင် (Device Token)",
  deviceTokenPlaceholder: "တစ်ကြိမ်သုံး မှတ်ပုံတင်တိုကင်ကို ထည့်ပါ...",
  pinEnteredAriaLabel: "PIN ဂဏန်း {count} လုံး ထည့်သွင်းပြီးပါပြီ",
  footerBrand: "{brandTitle} · {badgeLabel}",
};
