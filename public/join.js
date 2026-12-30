(function () {
  "use strict";
  var form = document.getElementById("joinForm");
  if (!form) return;

  var CHUNK = 4 * 1024 * 1024;
  var MB = 1024 * 1024;
  var DEFAULT_WA = "966568565622";
  var TRACKS = ["كتابة المحتوى", "التصوير", "التعليق الصوتي", "الإخراج", "الإضاءة", "التصميم", "المونتاج", "أخرى"];
  var CV_EXT = ["pdf", "doc", "docx", "jpg", "jpeg", "png", "webp"];
  var WORK_EXT = ["pdf", "jpg", "jpeg", "png", "webp", "mp4", "m4v", "mov", "webm"];
  var VIDEO_EXT = ["mp4", "m4v", "mov", "webm"];

  var $ = function (id) { return document.getElementById(id); };
  var nameEl = $("j-name"), trackEl = $("j-track"), otherWrap = $("j-other-wrap"), otherEl = $("j-other");
  var cvEl = $("j-cv"), cvLabel = $("j-cv-label"), cvDrop = cvEl.previousElementSibling;
  var portfolioEl = $("j-portfolio"), worksEl = $("j-works"), worksList = $("j-works-list");
  var phoneEl = $("j-phone"), submitBtn = $("j-submit"), statusEl = $("j-status");
  var progress = $("j-progress"), progressBar = $("j-progress-bar");
  var success = $("j-success"), waLink = $("j-wa"), againBtn = $("j-again");

  var cvFile = null;
  var workFiles = [];
  var waNumber = DEFAULT_WA;
  var busy = false;

  window.__TAWATUR_JOIN__ = {
    setWhatsapp: function (n) {
      var d = String(n || "").replace(/\D/g, "");
      if (/^05\d{8}$/.test(d)) d = "966" + d.slice(1);
      if (/^\d{8,15}$/.test(d)) waNumber = d;
    },
    setCopy: function (join) {
      if (!join) return;
      if (join.title) $("join-title").textContent = join.title;
      if (typeof join.text1 === "string" && join.text1) $("joinText1").textContent = join.text1;
      if (typeof join.text2 === "string" && join.text2) $("joinText2").textContent = join.text2;
      if (join.whatsapp) this.setWhatsapp(join.whatsapp);
    },
  };

  function asciiDigits(s) {
    return String(s || "")
      .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[\u06f0-\u06f9]/g, function (c) { return String(c.charCodeAt(0) - 0x06f0); });
  }

  function normalizeSaudiMobile(v) {
    var s = asciiDigits(v).replace(/[\s\-().]/g, "");
    if (s.indexOf("00966") === 0) s = "+" + s.slice(2);
    if (/^05\d{8}$/.test(s)) return "+966" + s.slice(1);
    var m = /^\+?966(5\d{8})$/.exec(s);
    if (m) return "+966" + m[1];
    return "";
  }

  function ext(file) {
    var n = String(file.name || "");
    var i = n.lastIndexOf(".");
    return i >= 0 ? n.slice(i + 1).toLowerCase() : "";
  }

  function fmtSize(b) {
    if (b >= MB) return (b / MB).toFixed(1) + " م.ب";
    return Math.max(1, Math.round(b / 1024)) + " ك.ب";
  }

  function setErr(id, input, msg) {
    var el = $(id);
    if (el) { el.textContent = msg || ""; el.hidden = !msg; }
    if (input) {
      if (msg) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }

  function setStatus(msg, isErr) {
    statusEl.textContent = msg || "";
    statusEl.classList.toggle("error", Boolean(isErr));
  }

  function portfolioOk(v) {
    var s = String(v || "").trim();
    if (!s) return true;
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return false;
      s = "https://" + s;
    }
    try {
      var u = new URL(s);
      return (u.protocol === "http:" || u.protocol === "https:") && u.hostname.indexOf(".") > 0;
    } catch (e) { return false; }
  }

  trackEl.addEventListener("change", function () {
    var other = trackEl.value === "أخرى";
    otherWrap.hidden = !other;
    if (other) otherEl.focus();
  });

  cvEl.addEventListener("change", function () {
    var f = cvEl.files && cvEl.files[0];
    setErr("j-cv-err", null, "");
    cvFile = null;
    if (!f) {
      cvLabel.textContent = "اختر ملف السيرة الذاتية";
      cvDrop.classList.remove("has-file");
      return;
    }
    if (CV_EXT.indexOf(ext(f)) === -1) {
      setErr("j-cv-err", null, "صيغة السيرة غير مدعومة. المسموح: PDF أو Word أو صورة.");
      cvEl.value = "";
      cvLabel.textContent = "اختر ملف السيرة الذاتية";
      cvDrop.classList.remove("has-file");
      return;
    }
    if (f.size > 10 * MB) {
      setErr("j-cv-err", null, "حجم السيرة أكبر من 10 ميجابايت.");
      cvEl.value = "";
      cvLabel.textContent = "اختر ملف السيرة الذاتية";
      cvDrop.classList.remove("has-file");
      return;
    }
    cvFile = f;
    cvLabel.textContent = f.name + " (" + fmtSize(f.size) + ")";
    cvDrop.classList.add("has-file");
  });

  function renderWorks() {
    worksList.textContent = "";
    worksList.hidden = workFiles.length === 0;
    workFiles.forEach(function (f, i) {
      var li = document.createElement("li");
      var sp = document.createElement("span");
      sp.textContent = f.name + " (" + fmtSize(f.size) + ")";
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = "إزالة";
      b.setAttribute("aria-label", "إزالة " + f.name);
      b.addEventListener("click", function () { workFiles.splice(i, 1); renderWorks(); });
      li.appendChild(sp);
      li.appendChild(b);
      worksList.appendChild(li);
    });
  }

  worksEl.addEventListener("change", function () {
    setErr("j-works-err", null, "");
    var files = Array.prototype.slice.call(worksEl.files || []);
    worksEl.value = "";
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (workFiles.length >= 3) { setErr("j-works-err", null, "الحد الأقصى 3 ملفات للأعمال."); break; }
      var e = ext(f);
      if (WORK_EXT.indexOf(e) === -1) { setErr("j-works-err", null, "صيغة غير مدعومة: " + f.name + ". المسموح صور أو فيديو أو PDF."); continue; }
      var isVid = VIDEO_EXT.indexOf(e) !== -1 || (f.type || "").indexOf("video/") === 0;
      if (isVid && f.size > 100 * MB) { setErr("j-works-err", null, "حجم الفيديو أكبر من 100 ميجابايت: " + f.name); continue; }
      if (!isVid && f.size > 10 * MB) { setErr("j-works-err", null, "حجم الملف أكبر من 10 ميجابايت: " + f.name); continue; }
      workFiles.push(f);
    }
    renderWorks();
  });

  function validate() {
    var ok = true, firstBad = null;
    function bad(el) { ok = false; if (!firstBad) firstBad = el; }
    if (nameEl.value.trim().length < 2) { setErr("j-name-err", nameEl, "اكتب اسمك."); bad(nameEl); } else setErr("j-name-err", nameEl, "");
    if (TRACKS.indexOf(trackEl.value) === -1) { setErr("j-track-err", trackEl, "اختر مسارك."); bad(trackEl); } else setErr("j-track-err", trackEl, "");
    if (trackEl.value === "أخرى" && !otherEl.value.trim()) { setErr("j-other-err", otherEl, "اكتب مسارك."); bad(otherEl); } else setErr("j-other-err", otherEl, "");
    if (!portfolioOk(portfolioEl.value)) { setErr("j-portfolio-err", portfolioEl, "الرابط غير صحيح. اكتبه مثل: https://..."); bad(portfolioEl); } else setErr("j-portfolio-err", portfolioEl, "");
    if (!normalizeSaudiMobile(phoneEl.value)) { setErr("j-phone-err", phoneEl, "اكتب رقم جوال سعودي صحيح، مثل 05XXXXXXXX أو ‎+9665XXXXXXXX."); bad(phoneEl); } else setErr("j-phone-err", phoneEl, "");
    if (firstBad) firstBad.focus();
    return ok;
  }

  function apiError(status, data) {
    var err = new Error(String(status));
    err.status = status;
    err.data = data || {};
    return err;
  }

  function parseJson(r) {
    return r.json().catch(function () { return {}; }).then(function (d) {
      if (!r.ok) throw apiError(r.status, d);
      return d;
    });
  }

  function uploadFile(file, role, onProgress) {
    return fetch("/api/apply/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: role, name: file.name, type: file.type || "", size: file.size }),
    }).then(parseJson).then(function (start) {
      var total = Math.ceil(file.size / CHUNK);
      var chain = Promise.resolve();
      for (var i = 0; i < total; i++) {
        (function (idx) {
          chain = chain.then(function () {
            return fetch("/api/apply/chunk?id=" + encodeURIComponent(start.id) + "&i=" + idx, {
              method: "POST",
              headers: { "Content-Type": "application/octet-stream" },
              body: file.slice(idx * CHUNK, Math.min(file.size, (idx + 1) * CHUNK)),
            }).then(parseJson).then(function () {
              if (onProgress) onProgress((idx + 1) / (total + 1));
            });
          });
        })(i);
      }
      return chain.then(function () {
        return fetch("/api/apply/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: start.id }),
        }).then(parseJson);
      }).then(function (res) {
        if (onProgress) onProgress(1);
        return res;
      });
    });
  }

  function buildMessage(app) {
    var origin = location.origin;
    var track = app.track === "أخرى" && app.trackOther ? "أخرى: " + app.trackOther : app.track;
    var lines = [
      "طلب انضمام - تواتُر",
      "",
      "الاسم: " + app.name,
      "المسار: " + track,
      "الرقم: " + String(app.phone || "").replace(/^\+/, ""),
      "رابط الأعمال: " + (app.portfolio || "لم يُرفق رابط"),
      "السيرة الذاتية: " + (app.cv ? origin + app.cv.url : "لم تُرفق"),
    ];
    if (app.works && app.works.length) {
      lines.push("الأعمال المرفوعة:");
      app.works.forEach(function (w, i) {
        lines.push((i + 1) + ". " + w.name + ": " + origin + w.url);
      });
    } else {
      lines.push("الأعمال المرفوعة: لا يوجد");
    }
    return lines.join("\n");
  }

  function showSuccess(waUrl) {
    waLink.href = waUrl;
    form.classList.add("is-done");
    success.hidden = false;
    setStatus("");
    try { success.focus({ preventScroll: true }); } catch (e) {}
    success.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  if (window.__TAWATUR_CONTENT_DONE__ && window.__TAWATUR_CONTENT_DATA__ && window.__TAWATUR_CONTENT_DATA__.content) {
    window.__TAWATUR_JOIN__.setCopy(window.__TAWATUR_CONTENT_DATA__.content.join);
  }

  againBtn.addEventListener("click", function () {
    form.reset();
    cvFile = null;
    workFiles = [];
    renderWorks();
    cvLabel.textContent = "اختر ملف السيرة الذاتية";
    cvDrop.classList.remove("has-file");
    otherWrap.hidden = true;
    success.hidden = true;
    form.classList.remove("is-done");
    waLink.href = "#";
    nameEl.focus();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    setStatus("");
    if (!validate()) return;

    busy = true;
    submitBtn.disabled = true;
    progress.hidden = false;
    progressBar.style.width = "2%";

    var files = [];
    if (cvFile) files.push({ file: cvFile, role: "cv" });
    workFiles.forEach(function (f) { files.push({ file: f, role: "work" }); });
    var totalBytes = files.reduce(function (a, x) { return a + x.file.size; }, 0) || 1;
    var doneBytes = 0;
    var cvId = "";
    var workIds = [];

    var chain = Promise.resolve();
    files.forEach(function (item, idx) {
      chain = chain.then(function () {
        setStatus("جارٍ رفع الملفات (" + (idx + 1) + " من " + files.length + ")…");
        return uploadFile(item.file, item.role, function (frac) {
          var pct = ((doneBytes + frac * item.file.size) / totalBytes) * 90;
          progressBar.style.width = Math.max(2, Math.round(pct)) + "%";
        }).then(function (res) {
          doneBytes += item.file.size;
          if (item.role === "cv") cvId = res.id;
          else workIds.push(res.id);
        }).catch(function (err) {
          err.fileName = item.file.name;
          throw err;
        });
      });
    });

    chain.then(function () {
      setStatus("جارٍ إرسال الطلب…");
      progressBar.style.width = "95%";
      return fetch("/api/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: nameEl.value.trim(),
          track: trackEl.value,
          trackOther: otherEl.value.trim(),
          phone: phoneEl.value.trim(),
          portfolio: portfolioEl.value.trim(),
          cvId: cvId,
          workIds: workIds,
          "bot-field": ($("j-hp") || {}).value || "",
        }),
      }).then(parseJson);
    }).then(function (res) {
      progressBar.style.width = "100%";
      if (res.ignored) { setStatus("تم استلام طلبك."); return; }
      if (res.whatsapp) window.__TAWATUR_JOIN__.setWhatsapp(res.whatsapp);
      var msg = buildMessage(res.application);
      var waUrl = "https://wa.me/" + waNumber + "?text=" + encodeURIComponent(msg);
      window.__TAWATUR_LAST_WA__ = waUrl;
      showSuccess(waUrl);
    }).catch(function (err) {
      var st = err && err.status;
      var code = err && err.data && err.data.error;
      var msg;
      if (st === 429) msg = "أرسلت عدة طلبات مؤخراً، حاول مرة أخرى بعد قليل.";
      else if (code === "bad_type" || st === 415) msg = "صيغة الملف غير مدعومة" + (err.fileName ? ": " + err.fileName : "") + ".";
      else if (code === "too_large" || st === 413) msg = "حجم الملف أكبر من المسموح" + (err.fileName ? ": " + err.fileName : "") + ".";
      else if (code === "validation") {
        var f = (err.data && err.data.fields) || {};
        if (f.phone) { setErr("j-phone-err", phoneEl, "اكتب رقم جوال سعودي صحيح، مثل 05XXXXXXXX."); }
        if (f.portfolio) { setErr("j-portfolio-err", portfolioEl, "الرابط غير صحيح."); }
        msg = "تأكد من البيانات المدخلة ثم حاول مرة أخرى.";
      } else msg = "تعذّر الإرسال، تأكد من الاتصال وحاول مرة أخرى.";
      setStatus(msg, true);
    }).finally(function () {
      busy = false;
      submitBtn.disabled = false;
      setTimeout(function () { progress.hidden = true; }, 600);
    });
  });
})();
