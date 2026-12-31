// Interface texts. Adding a language = adding one object here.

export const LANGS = { he: { dir: 'rtl', name: 'עברית' }, en: { dir: 'ltr', name: 'English' } };

export const STRINGS = {
  he: {
    title: 'טלפרומפטר',
    start: '▶ התחל הקראה',
    scriptLabel: 'תסריט',
    placeholder: 'כתבו או הדביקו כאן את התסריט. סימוני במה בסוגריים מרובעים, למשל [שקף 3] או [הפסקה], יוצגו בצבע אחר ולא ייספרו בזמן.',
    settingsAria: 'הגדרות תצוגה',
    wpm: 'מהירות', fontSize: 'גודל גופן', width: 'רוחב שורה', lineHeight: 'ריווח שורות',
    guidePos: 'גובה קו הקריאה', countdown: 'ספירה לאחור', mirrorH: 'מראה אופקית', mirrorV: 'מראה אנכית',
    wpmUnit: (v) => `${v} מילים לדקה`, guideUnit: (v) => `${v}% מלמעלה`,
    seconds: (v) => `${v} שניות`, none: 'בלי',
    stats: (words, time, wpm) => `${words} מילים · כ-${time} דקות ב-${wpm} מילים לדקה`,
    noScript: 'אין עדיין תסריט',
    saved: 'נשמר במכשיר הזה',
    saveFailed: 'השמירה נכשלה – כדאי להעתיק את הטקסט לגיבוי',
    keysSummary: 'קיצורי מקלדת וקליקר',
    keys: [
      [['רווח', 'PageDown'], 'התחל / עצור (בקליקר: הבא)'],
      [['PageUp', '→'], 'חמש שניות אחורה (בקליקר: הקודם)'],
      [['←'], 'חמש שניות קדימה'],
      [['↑', '↓'], 'מהירות'],
      [['+', '-'], 'גודל גופן'],
      [['R', 'Home'], 'מההתחלה, עם ספירה לאחור'],
      [['M'], 'מראה'], [['F'], 'מסך מלא'], [['Esc'], 'חזרה לעריכה'],
      [[], 'מגע ועכבר: הקשה לעצירה, גרירה או גלגלת לתיקון מיקום'],
    ],
    restart: 'מההתחלה', fullscreen: 'מסך מלא', edit: 'עריכה',
    slower: 'לאט יותר', faster: 'מהר יותר', play: 'התחל', pause: 'עצור',
    hudTime: (elapsed, left) => `${elapsed} / נותרו ${left}`,
    hudWpm: (v) => `${v} מ״ד`,
    sampleTitle: 'תסריט לדוגמה', untitled: 'ללא שם', newScript: '+ תסריט חדש', search: 'חיפוש בתסריטים',
    titlePh: 'שם התסריט', del: 'מחיקה', delConfirm: 'ללחוץ שוב למחיקה', libraryAria: 'התסריטים שלי',
    wordsShort: (n) => `${n} מילים`, conflict: 'גרסה מתנגשת',
    logout: 'יציאה', localMode: 'מצב מקומי – בלי חשבון ובלי סינכרון',
    sync_pending: 'ממתין לסינכרון…', sync_synced: 'מסונכרן', sync_offline: 'אין חיבור – השינויים נשמרים במכשיר',
    sync_error: 'שגיאת סינכרון – ננסה שוב',
    email: 'אימייל', password: 'סיסמה', login: 'כניסה', forgot: 'שכחתי סיסמה',
    inviteOnly: 'הכניסה למוזמנים בלבד.',
    loginMissing: 'יש למלא אימייל וסיסמה.', loginFailed: 'האימייל או הסיסמה שגויים.',
    forgotNeedsEmail: 'יש למלא אימייל, ואז ללחוץ שוב.',
    recoverSent: 'אם הכתובת רשומה, נשלח אליה קישור לאיפוס הסיסמה.',
    newPassword: 'סיסמה חדשה (8 תווים לפחות)', setPassword: 'שמירה וכניסה',
    passwordShort: 'הסיסמה צריכה לפחות 8 תווים.',
    inviteIntro: 'הוזמנת לטלפרומפטר. בחרו סיסמה כדי להיכנס.',
    recoveryIntro: 'בחרו סיסמה חדשה.',
    linkExpired: 'הקישור לא תקף או שכבר נוצל. אפשר לבקש קישור חדש.',
    sample: `[שקף 1]
שלום וברוכים הבאים לשיעור. זהו תסריט לדוגמה, אפשר למחוק אותו ולהדביק תסריט משלכם.

[שקף 2]
הטקסט נגלל בקצב קבוע לפי מילים לדקה. מונחים באנגלית כמו ISTQB, Test Case או Prompt נשארים במקומם בתוך המשפט.

[הפסקה]
סימוני במה בסוגריים מרובעים מוצגים בצבע אחר, ולא נספרים בהערכת הזמן.`,
  },
  en: {
    title: 'Teleprompter',
    start: '▶ Start reading',
    scriptLabel: 'Script',
    placeholder: 'Type or paste your script here. Stage cues in square brackets, such as [Slide 3] or [Pause], are shown in another colour and are not counted in the timing.',
    settingsAria: 'Display settings',
    wpm: 'Speed', fontSize: 'Font size', width: 'Line width', lineHeight: 'Line spacing',
    guidePos: 'Reading line height', countdown: 'Countdown', mirrorH: 'Mirror horizontally', mirrorV: 'Mirror vertically',
    wpmUnit: (v) => `${v} words per minute`, guideUnit: (v) => `${v}% from top`,
    seconds: (v) => `${v} seconds`, none: 'Off',
    stats: (words, time, wpm) => `${words} words · about ${time} min at ${wpm} words per minute`,
    noScript: 'No script yet',
    saved: 'Saved on this device',
    saveFailed: 'Saving failed – copy your text somewhere safe',
    keysSummary: 'Keyboard and clicker shortcuts',
    keys: [
      [['Space', 'PageDown'], 'Start / pause (clicker: next)'],
      [['PageUp', '←'], 'Back five seconds (clicker: previous)'],
      [['→'], 'Forward five seconds'],
      [['↑', '↓'], 'Speed'],
      [['+', '-'], 'Font size'],
      [['R', 'Home'], 'From the top, with countdown'],
      [['M'], 'Mirror'], [['F'], 'Full screen'], [['Esc'], 'Back to editing'],
      [[], 'Touch and mouse: tap to pause, drag or scroll to adjust position'],
    ],
    restart: 'From the top', fullscreen: 'Full screen', edit: 'Edit',
    slower: 'Slower', faster: 'Faster', play: 'Start', pause: 'Pause',
    hudTime: (elapsed, left) => `${elapsed} / ${left} left`,
    hudWpm: (v) => `${v} wpm`,
    sampleTitle: 'Sample script', untitled: 'Untitled', newScript: '+ New script', search: 'Search scripts',
    titlePh: 'Script name', del: 'Delete', delConfirm: 'Press again to delete', libraryAria: 'My scripts',
    wordsShort: (n) => `${n} words`, conflict: 'conflicting version',
    logout: 'Sign out', localMode: 'Local mode – no account, no sync',
    sync_pending: 'Waiting to sync…', sync_synced: 'Synced', sync_offline: 'No connection – changes are kept on this device',
    sync_error: 'Sync error – will retry',
    email: 'Email', password: 'Password', login: 'Sign in', forgot: 'Forgot password',
    inviteOnly: 'Access is by invitation only.',
    loginMissing: 'Enter your email and password.', loginFailed: 'Wrong email or password.',
    forgotNeedsEmail: 'Enter your email, then press again.',
    recoverSent: 'If that address is registered, a reset link is on its way.',
    newPassword: 'New password (at least 8 characters)', setPassword: 'Save and sign in',
    passwordShort: 'The password needs at least 8 characters.',
    inviteIntro: 'You were invited to the teleprompter. Choose a password to sign in.',
    recoveryIntro: 'Choose a new password.',
    linkExpired: 'This link is invalid or already used. You can request a new one.',
    sample: `[Slide 1]
Hello and welcome to the lesson. This is a sample script, delete it and paste your own.

[Slide 2]
The text scrolls at a steady pace set in words per minute, so the estimated lesson length stays accurate.

[Pause]
Stage cues in square brackets are shown in another colour and are not counted in the timing.`,
  },
};

export function detectLang() {
  return (navigator.language || 'he').toLowerCase().startsWith('he') ? 'he' : 'en';
}
