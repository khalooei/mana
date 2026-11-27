import GLib from 'gi://GLib';

export const interfaceLanguages = ['system', 'en', 'fa', 'ar', 'zh'];
const strings = {
    chooseSource: ['Choose a source', 'روش تبدیل را انتخاب کن', 'اختر مصدر الصوت', '选择音频来源'],
    liveTranscription: ['Live transcription', 'رونویسی زنده', 'التفريغ المباشر', '实时转写'],
    liveTip: ['See a draft while you speak', 'پیش‌نویس متن را هنگام صحبت ببین', 'شاهد مسودة النص أثناء التحدث', '说话时查看转写草稿'],
    uploadAudio: ['Upload an audio file', 'بارگذاری فایل صوتی', 'رفع ملف صوتي', '上传音频文件'],
    uploadTip: ['Transcribe a file up to 25 MB', 'تبدیل فایل تا ۲۵ مگابایت', 'تفريغ ملف بحجم يصل إلى 25 ميغابايت', '转写最大 25 MB 的文件'],
    selectFile: ['Choose an audio file', 'فایل صوتی را انتخاب کن', 'اختر ملفًا صوتيًا', '选择音频文件'],
    audioFiles: ['Audio and video with sound', 'فایل‌های صوتی و ویدیوهای دارای صدا', 'ملفات الصوت والفيديو المصحوب بصوت', '音频和有声视频文件'],
    pickerFailed: ['Could not open the system file picker.', 'باز کردن پنجرهٔ انتخاب فایل ممکن نبود.', 'تعذّر فتح نافذة اختيار الملفات.', '无法打开系统文件选择器。'],
    unsupportedFile: ['Choose a supported local audio or video file.', 'یک فایل صوتی یا ویدیویی محلی با قالب پشتیبانی‌شده انتخاب کن.', 'اختر ملف صوت أو فيديو محليًا بتنسيق مدعوم.', '请选择受支持的本地音频或视频文件。'],
    fileTooLarge: ['Choose a file no larger than 25 MB.', 'فایل باید حداکثر ۲۵ مگابایت باشد.', 'اختر ملفًا لا يتجاوز 25 ميغابايت.', '文件大小不得超过 25 MB。'],
    fileReadFailed: ['Could not read the selected file.', 'خواندن فایل انتخاب‌شده ممکن نبود.', 'تعذّرت قراءة الملف المحدد.', '无法读取选中的文件。'],
    waitingForVoice: ['Listening for speech…', 'در انتظار گفتار…', 'في انتظار الكلام…', '正在等待语音…'],
    noVoice: ['No speech detected. Check the microphone and try again.', 'گفتاری تشخیص داده نشد. میکروفن را بررسی کن و دوباره تلاش کن.', 'لم يُكتشف كلام. تحقق من الميكروفون وحاول مجددًا.', '未检测到语音，请检查麦克风后重试。'],
    silenceStops: ['Recording stops automatically after a pause.', 'ضبط پس از مکث خودکار پایان می‌یابد.', 'يتوقف التسجيل تلقائيًا بعد التوقف عن الكلام.', '说话停顿后会自动停止录音。'],
    liveDraft: ['Live draft · final text appears when recording ends', 'پیش‌نویس زنده · متن نهایی پس از پایان ضبط', 'مسودة مباشرة · يظهر النص النهائي بعد التسجيل', '实时草稿 · 录音结束后生成最终文本'],
    liveUnavailable: ['Live preview unavailable. Final transcription will still run.', 'پیش‌نمایش زنده در دسترس نیست. متن نهایی همچنان درخواست می‌شود.', 'المعاينة المباشرة غير متاحة. سيظل التفريغ النهائي جاريًا.', '实时预览不可用，录音结束后仍会转写。'],
    panelReady: ['Ready', 'آماده', 'جاهز', '就绪'],
    showStatus: ['Show status', 'نمایش وضعیت', 'عرض الحالة', '查看状态'],
    showTranscript: ['Show transcript', 'نمایش متن', 'عرض النص', '查看转写文本'],
    showOrb: ['Show floating orb', 'نمایش دایرهٔ شناور', 'إظهار الزر العائم', '显示悬浮圆钮'],
    showPanel: ['Show top-bar icon', 'نمایش نماد در نوار بالا', 'إظهار الأيقونة في الشريط العلوي', '显示顶栏图标'],
    hidePanel: ['Hide top-bar icon', 'پنهان کردن نماد نوار بالا', 'إخفاء الأيقونة من الشريط العلوي', '隐藏顶栏图标'],
    officialWebsite: ['Official website', 'سایت رسمی', 'الموقع الرسمي', '官方网站'],
    developerWebsite: ['Developer profile', 'صفحهٔ توسعه‌دهنده', 'صفحة المطوّر', '开发者主页'],
    newVersion: ['New version available', 'نسخهٔ جدید در دسترس است', 'يتوفر إصدار جديد', '有新版本'],
    updatePendingRestart: ['Updated · sign in again to load', 'نصب شد · پس از ورود دوباره بارگذاری می‌شود', 'تم التحديث · أعد تسجيل الدخول', '已更新 · 重新登录后生效'],
    connectionTest: ['API connection', 'اتصال به API', 'اتصال API', 'API 连接'],
    testConnection: ['Test connection', 'تست اتصال', 'اختبار الاتصال', '测试连接'],
    connectionHint: ['Sends a short generated audio sample to the configured API.', 'یک نمونهٔ صوتی کوتاه تولیدشده به API تنظیم‌شده فرستاده می‌شود.', 'يرسل عينة صوتية قصيرة مولّدة إلى API المحددة.', '向配置的 API 发送一小段生成的测试音频。'],
    connectionTesting: ['Testing the endpoint and model…', 'در حال آزمایش سرویس و مدل…', 'جارٍ اختبار عنوان الخدمة والنموذج…', '正在测试端点和模型…'],
    connectionSuccess: ['Connected · the API accepted the test request.', 'اتصال موفق · سرویس درخواست آزمایشی را پذیرفت.', 'تم الاتصال · قبلت الخدمة طلب الاختبار.', '连接成功 · API 已接受测试请求。'],
    connectionFailed: ['Connection test failed.', 'تست اتصال ناموفق بود.', 'فشل اختبار الاتصال.', '连接测试失败。'],
    testServiceRejected: ['The API rejected the test request', 'سرویس درخواست آزمایشی را رد کرد', 'رفضت الخدمة طلب الاختبار', 'API 拒绝了测试请求'],
    testUnexpectedResponse: ['The server responded, but did not return a supported transcription response.', 'سرور پاسخ داد، اما پاسخ در قالب پشتیبانی‌شدهٔ رونویسی نبود.', 'استجاب الخادم، لكن الرد لم يكن بتنسيق تفريغ مدعوم.', '服务器已响应，但转写响应格式不受支持。'],
    preferences: ['Preferences', 'تنظیمات', 'الإعدادات', '设置'],
    speechToText: ['Speech to text', 'تبدیل گفتار به متن', 'تحويل الكلام إلى نص', '语音转文字'],
    start: ['Start recording', 'شروع ضبط', 'بدء التسجيل', '开始录音'],
    recording: ['Recording', 'در حال ضبط', 'جارٍ التسجيل', '正在录音'],
    stop: ['Finish recording', 'پایان ضبط', 'إنهاء التسجيل', '结束录音'],
    processing: ['Transcribing', 'در حال تبدیل به متن', 'جارٍ تفريغ الصوت', '正在转写'],
    ready: ['Transcript ready', 'متن آماده است', 'النص جاهز', '转写完成'],
    failed: ['Transcription failed', 'تبدیل کامل نشد', 'تعذّر تفريغ الصوت', '转写失败'],
    close: ['Close', 'بستن', 'إغلاق', '关闭'],
    cancel: ['Cancel', 'لغو', 'إلغاء', '取消'],
    retry: ['Try again', 'تلاش دوباره', 'إعادة المحاولة', '重试'],
    newRecording: ['New recording', 'ضبط جدید', 'تسجيل جديد', '新录音'],
    clickToRecord: ['Click the orb to record.', 'برای ضبط روی دایره کلیک کنید.', 'انقر على الزر الدائري لبدء التسجيل.', '点击悬浮圆钮开始录音。'],
    waiting: ['Waiting for your transcription service…', 'در انتظار پاسخ سرویس انتخاب‌شده…', 'في انتظار استجابة خدمة تحويل الكلام إلى نص…', '正在等待转写服务响应…'],
    copied: ['Copied to the clipboard.', 'در کلیپ‌بورد کپی شد.', 'تم النسخ إلى الحافظة.', '已复制到剪贴板。'],
    copy: ['Copy transcript', 'کپی متن', 'نسخ النص', '复制文本'],
    copyAgain: ['Copy again', 'کپی دوباره', 'النسخ مجددًا', '再次复制'],
    audioSource: ['Recording stopped. Check your microphone input.', 'ضبط قطع شد. ورودی میکروفن را بررسی کنید.', 'توقف التسجيل. تحقق من إدخال الميكروفون.', '录音已停止，请检查麦克风输入。'],
    invalidEndpoint: ['Enter a valid HTTP or HTTPS service URL.', 'آدرس معتبر HTTP یا HTTPS وارد کنید.', 'أدخل عنوان خدمة صالحًا عبر HTTP أو HTTPS.', '请输入有效的 HTTP 或 HTTPS 服务地址。'],
    invalidModel: ['Enter a transcription model name.', 'نام مدل گفتار به متن را وارد کنید.', 'أدخل اسم نموذج تحويل الكلام إلى نص.', '请输入语音转写模型名称。'],
    invalidLanguage: ['Use a two-letter language code, such as en, fa, ar, or zh.', 'کد دوحرفی زبان را وارد کنید، مانند fa، en، ar یا zh.', 'استخدم رمز لغة من حرفين، مثل ar أو en أو fa أو zh.', '请使用两字母语言代码，例如 zh、en、fa 或 ar。'],
    missingRecorder: ['Install GStreamer using the setup guide to record audio.', 'برای ضبط صدا، GStreamer را طبق راهنمای نصب اضافه کنید.', 'ثبّت GStreamer وفق دليل الإعداد لتسجيل الصوت.', '请按安装指南安装 GStreamer，以启用录音。'],
    recorderFailed: ['Could not record audio. Check your microphone and GStreamer plugins.', 'ضبط صدا کامل نشد. میکروفن و افزونه‌های GStreamer را بررسی کنید.', 'تعذّر تسجيل الصوت. تحقق من الميكروفون وإضافات GStreamer.', '无法录制音频，请检查麦克风和 GStreamer 插件。'],
    shortRecording: ['The recording is too short. Speak a little longer and try again.', 'ضبط خیلی کوتاه است. کمی بیشتر صحبت کنید و دوباره تلاش کنید.', 'التسجيل قصير جدًا. تحدث لمدة أطول ثم أعد المحاولة.', '录音过短，请多说一会儿后重试。'],
    keyReadFailed: ['Could not read the API key from your keyring.', 'خواندن کلید API از دسته‌کلید سیستم ممکن نبود.', 'تعذّرت قراءة مفتاح API من حلقة المفاتيح.', '无法从系统密钥环读取 API 密钥。'],
    keySaveFailed: ['Could not save the API key in your keyring.', 'ذخیرهٔ کلید API در دسته‌کلید سیستم ممکن نبود.', 'تعذّر حفظ مفتاح API في حلقة المفاتيح.', '无法将 API 密钥保存到系统密钥环。'],
    invalidKey: ['The API key must not contain spaces or line breaks.', 'کلید API نباید فاصله یا خط جدید داشته باشد.', 'يجب ألا يحتوي مفتاح API على مسافات أو أسطر جديدة.', 'API 密钥不得包含空格或换行符。'],
    networkFailed: ['Could not reach the service. Check the address and network connection.', 'ارتباط با سرویس برقرار نشد. آدرس و اتصال شبکه را بررسی کنید.', 'تعذّر الاتصال بالخدمة. تحقق من العنوان واتصال الشبكة.', '无法连接服务，请检查地址和网络连接。'],
    serviceFailed: ['Service error', 'خطای سرویس', 'خطأ في الخدمة', '服务错误'],
    noTranscript: ['The service returned no transcript.', 'سرویس متنی برنگرداند.', 'لم تُرجع الخدمة نصًا.', '服务未返回转写文本。'],
    tagline: ['Your personal desktop assistant for voice notes and dictation.', 'دستیار شخصی دسکتاپ برای یادداشت صوتی و دیکته.', 'مساعدك الشخصي على سطح المكتب للإملاء وتدوين الملاحظات الصوتية.', '桌面个人助手，支持口述记录和语音听写。'],
    provider: ['OpenAI-compatible transcription', 'تبدیل گفتار به متن با API سازگار با OpenAI', 'تحويل الكلام إلى نص باستخدام API متوافق مع OpenAI', 'OpenAI 兼容语音转写'],
    providerTip: ['Use an API base URL or the full audio/transcriptions endpoint.', 'آدرس پایهٔ API یا مسیر کامل audio/transcriptions را وارد کنید.', 'أدخل عنوان API الأساسي أو المسار الكامل audio/transcriptions.', '输入 API 基础地址或完整的 audio/transcriptions 端点。'],
    endpoint: ['API endpoint', 'آدرس API', 'عنوان API', 'API 端点'],
    model: ['Transcription model', 'مدل گفتار به متن', 'نموذج تحويل الكلام إلى نص', '语音转写模型'],
    speechLanguage: ['Spoken language code (optional)', 'کد زبان گفتار (اختیاری)', 'رمز لغة الكلام (اختياري)', '语音语言代码（可选）'],
    secret: ['API key (optional)', 'کلید API (اختیاری)', 'مفتاح API (اختياري)', 'API 密钥（可选）'],
    save: ['Save service settings', 'ذخیرهٔ تنظیمات سرویس', 'حفظ إعدادات الخدمة', '保存服务设置'],
    saved: ['Service settings saved.', 'تنظیمات سرویس ذخیره شد.', 'تم حفظ إعدادات الخدمة.', '服务设置已保存。'],
    desktop: ['Desktop', 'دسکتاپ', 'سطح المكتب', '桌面'],
    orbPosition: ['Orb position', 'جای دایرهٔ شناور', 'موضع الزر العائم', '悬浮圆钮位置'],
    orbPositionTip: ['Drag the orb anywhere. Use this setting to return it to a corner.', 'دایره را به هر نقطه‌ای بکشید. برای برگرداندن آن به گوشه، از این تنظیم استفاده کنید.', 'اسحب الزر إلى أي مكان. استخدم هذا الإعداد لإعادته إلى إحدى الزوايا.', '可将悬浮圆钮拖到任意位置，也可以在这里将它移回屏幕角落。'],
    resetOrbPosition: ['Return to corner', 'برگرداندن به گوشه', 'إعادة الزر إلى الزاوية', '移回屏幕角落'],
    bottomRight: ['Bottom right', 'پایین راست', 'أسفل اليمين', '右下角'],
    bottomLeft: ['Bottom left', 'پایین چپ', 'أسفل اليسار', '左下角'],
    topRight: ['Top right', 'بالا راست', 'أعلى اليمين', '右上角'],
    topLeft: ['Top left', 'بالا چپ', 'أعلى اليسار', '左上角'],
    autoCopy: ['Copy automatically', 'کپی خودکار متن', 'النسخ تلقائيًا', '自动复制'],
    autoCopyTip: ['Put each transcript on the clipboard when it’s ready', 'نتیجه را پس از دریافت در کلیپ‌بورد قرار می‌دهد', 'نسخ النص إلى الحافظة عند اكتماله', '转写完成后自动复制到剪贴板'],
    interfaceLanguage: ['Interface language', 'زبان رابط', 'لغة الواجهة', '界面语言'],
    systemLanguage: ['System language', 'زبان سیستم', 'لغة النظام', '系统语言'],
    about: ['About', 'درباره', 'حول', '关于'],
    author: ['Developed by Mohammad Khalooei', 'توسعه‌دهنده: Mohammad Khalooei', 'تطوير Mohammad Khalooei', '由 Mohammad Khalooei 开发'],
    updates: ['Updates', 'به‌روزرسانی‌ها', 'التحديثات', '更新'],
    repository: ['GitHub repository (owner/repo)', 'مخزن GitHub به‌شکل owner/repo', 'مستودع GitHub بصيغة owner/repo', 'GitHub 仓库（owner/repo）'],
    repoHint: ['Press Enter to save the public release repository.', 'برای ذخیرهٔ مخزن عمومی انتشار، Enter را بزنید.', 'اضغط Enter لحفظ مستودع الإصدارات العام.', '按 Enter 保存公开发行仓库。'],
    badRepository: ['Enter a public GitHub repository as owner/repo.', 'مخزن عمومی GitHub را به‌شکل owner/repo وارد کنید.', 'أدخل مستودع GitHub عامًا بصيغة owner/repo.', '请以 owner/repo 格式输入公开的 GitHub 仓库。'],
    automaticUpdates: ['Install updates automatically', 'نصب خودکار به‌روزرسانی‌ها', 'تثبيت التحديثات تلقائيًا', '自动安装更新'],
    updateTip: ['Install new versions found during the daily GitHub check.', 'نسخه‌ای که در بررسی روزانهٔ GitHub پیدا می‌شود خودکار نصب می‌شود.', 'تثبيت الإصدارات الجديدة التي يعثر عليها الفحص اليومي لـ GitHub.', '自动安装每天在 GitHub 找到的新版本。'],
    checkUpdates: ['Check for updates', 'بررسی به‌روزرسانی', 'التحقق من التحديثات', '检查更新'],
    checking: ['Checking…', 'در حال بررسی…', 'جارٍ التحقق…', '正在检查…'],
    downloadingUpdate: ['Downloading', 'در حال دانلود', 'جارٍ التنزيل', '正在下载'],
    verifyingUpdate: ['Verifying the package…', 'در حال بررسی صحت بسته…', 'جارٍ التحقق من الحزمة…', '正在校验安装包…'],
    installingUpdate: ['Installing…', 'در حال نصب…', 'جارٍ التثبيت…', '正在安装…'],
    updateComplete: ['Update installed', 'به‌روزرسانی نصب شد', 'تم تثبيت التحديث', '更新已安装'],
    upToDate: ['Mana is up to date.', 'جدیدترین نسخه نصب است.', 'لديك أحدث إصدار من Mana.', 'Mana 已是最新版本。'],
    updateInstalled: ['Update installed. Sign out and back in to use it.', 'به‌روزرسانی نصب شد. برای استفاده، از نشست خارج شوید و دوباره وارد شوید.', 'تم تثبيت التحديث. سجّل الخروج ثم ادخل مجددًا لاستخدامه.', '更新已安装。请注销并重新登录以使用新版本。'],
    updateBusy: ['An update check is already running.', 'بررسی دیگری در جریان است.', 'جارٍ التحقق من التحديثات بالفعل.', '更新检查已在进行中。'],
    incompatibleUpdate: ['The latest release requires another GNOME Shell version.', 'نسخهٔ جدید به نسخهٔ دیگری از GNOME Shell نیاز دارد.', 'يتطلب الإصدار الأحدث نسخة مختلفة من GNOME Shell.', '最新发行版需要其他版本的 GNOME Shell。'],
    updatePackageMissing: ['A newer release exists, but its Mana ZIP is missing.', 'نسخهٔ جدیدتر منتشر شده، اما بستهٔ ZIP نصب آن موجود نیست.', 'يتوفر إصدار أحدث لكن حزمة ZIP الخاصة به مفقودة.', '有更新的发行版，但缺少对应的安装 ZIP。'],
    updateError: ['Update check failed. Verify the public repository and its release package.', 'بررسی به‌روزرسانی ناموفق بود. مخزن عمومی و بستهٔ انتشار را بررسی کنید.', 'تعذّر التحقق. تحقق من المستودع العام وحزمة الإصدار.', '检查更新失败，请核对公开仓库及其发行包。'],
};

export function localization(preferred) {
    const locale = (preferred === 'system' ? GLib.get_language_names()[0] : preferred).split(/[_\-.@]/)[0];
    const index = Math.max(0, interfaceLanguages.slice(1).indexOf(locale));
    return { rtl: locale === 'fa' || locale === 'ar', t: key => strings[key]?.[index] ?? key };
}

export class LocalizedError extends Error {
    constructor(key, detail = '') {
        super(key);
        this.detail = detail;
    }
}

export function errorMessage(error, t, fallback) {
    if (error instanceof LocalizedError) {
        const message = t(error.message);
        return error.detail ? `${message} · ${error.detail}` : message;
    }
    return t(fallback);
}
