import type { Messages } from "./messages";

export const profileEn = {
  revokedSessionsNone: "No other active sessions on other devices.",
  revokedSessionsSingular: "1 other active session was signed out across other devices.",
  revokedSessionsPlural: "{count} other active sessions were signed out across other devices.",
  loadProfileError: "Failed to load user profile.",
  updateProfileError: "Failed to update personal profile.",
  changePasswordError: "Failed to change password.",
  unableUpdatePasswordError: "Unable to update password.",
  updatePosPinError: "Failed to update Counter POS PIN.",
  unableUpdatePosPinError: "Unable to update Counter POS PIN.",
  checkMinLength: "10+ chars",
  checkMixedCase: "Upper & lowercase",
  checkSpecialOrDigit: "Number or symbol",
  profileErrorTitle: "Profile error",
  errorTitle: "Error",
  phonePlaceholder: "09250001001",
  passwordsMatch: "Passwords match",
  passwordsDoNotMatch: "Passwords do not match",
  posPinPlaceholder: "4–8 digits",
  posPinConfirmPlaceholder: "Repeat PIN",
} as const;

export type ProfileMessages = Messages<typeof profileEn>;

export const profileMy: ProfileMessages = {
  revokedSessionsNone: "အခြား စက်များတွင် ဝင်ရောက်ထားသော အကောင့်မရှိပါ။",
  revokedSessionsSingular: "အခြား စက်/ဘရောက်ဇာ ၁ ခုမှ ဝင်ရောက်မှုကို လုံခြုံရေးအတွက် အလိုအလျောက် ပိတ်သိမ်းပြီးပါပြီ။",
  revokedSessionsPlural:
    "အခြား စက်/ဘရောက်ဇာ {count} ခုမှ ဝင်ရောက်မှုများကို လုံခြုံရေးအတွက် အလိုအလျောက် ပိတ်သိမ်းပြီးပါပြီ။",
  loadProfileError: "ကိုယ်ရေးအချက်အလက်ကို ဖတ်ရှု၍မရပါ။",
  updateProfileError: "ကိုယ်ရေးအချက်အလက် ပြင်ဆင်၍မရပါ။",
  changePasswordError: "စကားဝှက် ပြောင်းလဲ၍မရပါ။",
  unableUpdatePasswordError: "စကားဝှက် အပ်ဒိတ်လုပ်၍မရပါ။",
  updatePosPinError: "ကောင်တာ POS PIN ပြောင်းလဲ၍မရပါ။",
  unableUpdatePosPinError: "ကောင်တာ POS PIN အပ်ဒိတ်လုပ်၍မရပါ။",
  checkMinLength: "စာလုံး ၁၀+ လုံး",
  checkMixedCase: "စာလုံးအကြီး/အသေး",
  checkSpecialOrDigit: "ဂဏန်း သို့မဟုတ် သင်္ကေတ",
  profileErrorTitle: "ပရိုဖိုင် အမှား",
  errorTitle: "အမှားဖြစ်ပွားပါသည်",
  phonePlaceholder: "09250001001",
  passwordsMatch: "စကားဝှက် ကိုက်ညီပါသည်",
  passwordsDoNotMatch: "စကားဝှက် မကိုက်ညီပါ",
  posPinPlaceholder: "ဂဏန်း ၄–၈ လုံး",
  posPinConfirmPlaceholder: "PIN ထပ်မံရိုက်ထည့်ပါ",
};
