(function () {
  "use strict";

  var ICON_PATHS = {
    camera: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
    mic: '<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M8 6h8M8 9h8M4.5 10.5a7.5 7.5 0 0 0 15 0M12 18v4M7 22h10"/>',
    clapper: '<path d="M3 9h18v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 9 2 4.5 20 2l1 4.5zM7 4l3 4M13 3l3 4M10 13l5 2.5-5 2.5z"/>',
    broadcast: '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
    drone: '<circle cx="5" cy="5" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/><path d="m7 7 10 10M17 7 7 17"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/>',
    edit: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M11 3v18M7 9v6M16 15v6M15 3v6"/>',
    audio: '<path d="M2 12h2M6 8v8M10 4v16M14 7v10M18 9v6M22 12h-1"/>',
  };

  var ICON_LABELS = {
    camera: "كاميرا فيديو",
    mic: "ميكروفون بودكاست",
    clapper: "كلاكيت تصوير",
    broadcast: "بث مباشر",
    drone: "درون تصوير جوي",
    edit: "مونتاج وألوان",
    audio: "موجة صوتية",
  };

  var CAT_LABELS = {
    events: "المؤتمرات والفعاليات",
    podcast: "البودكاست",
    video: "تصوير الفيديو",
  };

  var SOCIAL_LABELS = {
    x: "إكس (X)",
    instagram: "إنستغرام",
    tiktok: "تيك توك",
    youtube: "يوتيوب",
    snapchat: "سناب شات",
    linkedin: "لينكدإن",
  };

  function makeIconSvg(name) {
    var inner = ICON_PATHS[name] || ICON_PATHS.camera;
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "mi");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.65");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.innerHTML = inner;
    return svg;
  }

  function safeUrl(u) {
    if (typeof u !== "string") return "";
    var s = u.trim();
    if (!s) return "";
    if (/^(https?:\/\/|\/|images\/|brand\/|media\/)/i.test(s) && !/[\u0000-\u001f]/.test(s)) {
      return s;
    }
    return "";
  }

  function parseEmbedUrl(u) {
    var s = safeUrl(u);
    if (!s) return null;
    // YouTube
    var yt = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (yt) {
      return { type: "iframe", src: "https://www.youtube-nocookie.com/embed/" + yt[1] + "?rel=0&autoplay=1" };
    }
    // Vimeo
    var vm = s.match(/vimeo\.com\/(?:video\/)?(\d{5,12})/);
    if (vm) {
      return { type: "iframe", src: "https://player.vimeo.com/video/" + vm[1] + "?autoplay=1" };
    }
    return { type: "video", src: s };
  }

  var DEFAULTS = {
    seo: {
      title: "تواتُر للإنتاج الإعلامي | Tawatur Media Production",
      description: "تواتُر للإنتاج الإعلامي: إنتاج مرئي وتغطية مؤتمرات وفعاليات وبودكاست.",
    },
    hero: {
      brandName: "تواتُر",
      brandNameEn: "TAWATUR",
      subtitle: "إنتاج مرئي وتغطية مؤتمرات وفعاليات وبودكاست",
      ctaPrimary: "شاهد أعمالنا",
      ctaSecondary: "اطلب عرض سعر",
      ctaReel: "شاهد الشو ريل",
      headerCta: "اطلب عرض سعر",
    },
    sections: {
      servicesTitle: "خدماتنا",
      servicesIntro: "ثلاث خدمات أساسية، ننفذها بفريق تصوير ومعدات إنتاج متكاملة.",
      workTitle: "أعمالنا",
      workIntro: "النماذج المعروضة مؤقتة، وستُستبدل بالأعمال الفعلية لاحقاً.",
      btsTitle: "كواليس ومعداتنا",
      btsIntro: "نجهّز لكل مشروع فريق التصوير والإضاءة والصوت الذي يناسبه.",
      processTitle: "مراحل العمل",
      processIntro: "",
      contactTitle: "اطلب عرض سعر",
      contactIntro: "أرسل تفاصيل مشروعك، وسنتواصل معك لمناقشة المتطلبات وتقديم عرض السعر.",
    },
    services: [
      {
        id: "events",
        title: "تغطية المؤتمرات والفعاليات",
        description: "تصوير المؤتمرات والمعارض والفعاليات الرسمية بعدة كاميرات، مع التصوير الفوتوغرافي والبث المباشر وتجهيز فيلم ملخص للحدث.",
        items: [],
        icon: "camera",
        ctaLabel: "اطلب تغطية فعاليتك",
        orderValue: "تغطية مؤتمر/فعالية",
        image: "images/svc-events.webp",
        featured: true,
      },
      {
        id: "podcast",
        title: "إنتاج البودكاست",
        description: "تسجيل حلقات البودكاست الصوتية والمرئية في الاستوديو أو في موقعك، وتسليمها جاهزة للنشر.",
        items: [],
        icon: "mic",
        ctaLabel: "اطلب إنتاج بودكاست",
        orderValue: "بودكاست",
        image: "images/svc-podcast.webp",
        featured: false,
      },
      {
        id: "video",
        title: "تصوير الفيديو حسب الطلب",
        description: "أفلام تعريفية وإعلانية ومحتوى لوسائل التواصل، من الفكرة والتجهيز حتى المونتاج والتسليم.",
        items: [],
        icon: "clapper",
        ctaLabel: "اطلب تصوير فيديو",
        orderValue: "تصوير فيديو",
        image: "images/svc-video.webp",
        featured: false,
      },
    ],
    bts: {
      aboutText: "",
      gallery: [
        { caption: "طاقم التصوير", image: "images/bts-crew.webp", alt: "طاقم تصوير يوجّه المشاركين في موقع التصوير" },
        { caption: "كاميرات الفيديو", image: "images/bts-camera.webp", alt: "مصوّر خلف كاميرا فيديو" },
        { caption: "الإضاءة", image: "images/bts-light.webp", alt: "فنّي يضبط إضاءة الاستوديو" },
        { caption: "الصوت والمزج", image: "images/bts-mixer.webp", alt: "طاولة مزج صوت" },
        { caption: "المونتاج", image: "images/bts-edit.webp", alt: "مونتير يعمل على محطة مونتاج" },
      ],
      capabilities: [
        { icon: "camera", label: "تصوير متعدد الكاميرات" },
        { icon: "broadcast", label: "البث المباشر" },
        { icon: "drone", label: "التصوير الجوي بالدرون" },
        { icon: "edit", label: "تصحيح الألوان والمونتاج" },
        { icon: "audio", label: "تسجيل الصوت وهندسته" },
      ],
    },
    steps: [
      { title: "نفهم طلبك", description: "نستمع لتفاصيل المشروع ونحدد الخدمة والموعد والموقع." },
      { title: "نخطط ونجهّز", description: "نضع خطة التصوير ونحدد الفريق والمعدات اللازمة." },
      { title: "نصوّر ونسجّل", description: "ينفذ الفريق التصوير والتسجيل في الموقع أو الاستوديو." },
      { title: "نمنتج ونسلّم", description: "نراجع المواد معك ونسلّم العمل النهائي جاهزاً للنشر." },
    ],
    work: [
      { id: "sample-1", title: "تغطية مؤتمر", category: "events", thumb: "images/work-events-1.webp", videoUrl: "", isSample: true },
      { id: "sample-2", title: "حلقة بودكاست مرئية", category: "podcast", thumb: "images/work-podcast-1.webp", videoUrl: "", isSample: true },
      { id: "sample-3", title: "تصوير في استوديو", category: "video", thumb: "images/work-video-1.webp", videoUrl: "", isSample: true },
      { id: "sample-4", title: "تغطية فعالية", category: "events", thumb: "images/work-events-3.webp", videoUrl: "", isSample: true },
      { id: "sample-5", title: "تغطية ملتقى", category: "events", thumb: "images/work-events-2.webp", videoUrl: "", isSample: true },
      { id: "sample-6", title: "تسجيل بودكاست صوتي", category: "podcast", thumb: "images/work-podcast-2.webp", videoUrl: "", isSample: true },
      { id: "sample-7", title: "مقابلة مصوّرة", category: "video", thumb: "images/work-video-2.webp", videoUrl: "", isSample: true },
      { id: "sample-8", title: "فيديو إعلاني", category: "video", thumb: "images/work-video-3.webp", videoUrl: "", isSample: true },
      { id: "sample-9", title: "تصوير مقابلة خلال فعالية", category: "events", thumb: "images/work-events-4.webp", videoUrl: "", isSample: true },
    ],
    contact: {
      phone: "",
      email: "",
      address: "",
      whatsapp: "",
      social: {
        x: "",
        instagram: "",
        tiktok: "",
        youtube: "",
        snapchat: "",
        linkedin: "",
      },
    },
    join: {
      title: "انضم إلينا",
      text1: "تعرف تكتب محتوى إبداعي؟ تصويرك احترافي؟ عندك موهبة التعليق الصوتي؟ عندك شغف الإخراج وفن الإضاءة، أو حتى تصميم ومونتاج مبهر؟",
      text2: "من الآخر: عندك شغف للعمل الإعلامي وخبرات سابقة، والأهم منها كلها البال لازم يكون وسييييييع",
      whatsapp: "966568565622",
    },
    footer: {
      tagline: "إنتاج مرئي وتغطية مؤتمرات وفعاليات وبودكاست.",
      copyright: "",
    },
  };

  window.TAWATUR_ICONS = {
    PATHS: ICON_PATHS,
    LABELS: ICON_LABELS,
    makeSvg: makeIconSvg,
  };
  window.TAWATUR_CATS = CAT_LABELS;
  window.TAWATUR_SOCIALS = SOCIAL_LABELS;
  window.TAWATUR_DEFAULTS = DEFAULTS;
  window.TAWATUR_UTILS = {
    safeUrl: safeUrl,
    parseEmbedUrl: parseEmbedUrl,
    cloneDefaults: function () { return JSON.parse(JSON.stringify(DEFAULTS)); },
  };
})();
