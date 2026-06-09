(function () {
  const API_DEFAULT = "http://localhost:3001";
  const storage = {
    profileName: "sagini.profile.name",
    profileEmail: "sagini.profile.email",
    subjects: "sagini.profile.subjects",
    classSize: "sagini.profile.classSize",
    teachingStyle: "sagini.profile.teachingStyle",
    lastLesson: "sagini.lesson.last",
    localPlans: "sagini.plans.local",
    queuedPlans: "sagini.plans.queued",
    authToken: "sagini.auth.token",
    authUser: "sagini.auth.user",
    apiBase: "sagini.api.base",
    analyticsQueue: "sagini.analytics.queue",
    feedbackQueue: "sagini.feedback.queue"
  };

  const state = {
    templates: [],
    library: [],
    user: null,
    analyticsTimer: null
  };

  function getStoredValue(key, fallback = "") {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function setStoredValue(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      // Local storage not available.
    }
  }

  function removeStoredValue(key) {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      // Local storage not available.
    }
  }

  function parseJSON(value, fallback) {
    if (!value) return fallback;
    try {
      return JSON.parse(value);
    } catch (error) {
      return fallback;
    }
  }

  function getApiBase() {
    const stored = getStoredValue(storage.apiBase, API_DEFAULT).trim();
    return stored.replace(/\/$/, "");
  }

  function getAuthToken() {
    return getStoredValue(storage.authToken, "");
  }

  function setAuth(user, token) {
    state.user = user;
    if (token) setStoredValue(storage.authToken, token);
    if (user) setStoredValue(storage.authUser, JSON.stringify(user));
  }

  function getUserRole() {
    return state.user?.role || "teacher";
  }

  function isAdmin() {
    return getUserRole() === "admin";
  }

  function isAgent() {
    return ["agent", "admin"].includes(getUserRole());
  }

  function applyRoleVisibility() {
    const adminLinks = document.querySelectorAll(".role-admin");
    const agentLinks = document.querySelectorAll(".role-agent");
    adminLinks.forEach((link) => link.classList.toggle("is-hidden", !isAdmin()));
    agentLinks.forEach((link) => link.classList.toggle("is-hidden", !isAgent()));
  }

  async function apiRequest(path, options = {}) {
    const base = getApiBase();
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {})
    };
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const payload =
      options.body && typeof options.body !== "string"
        ? JSON.stringify(options.body)
        : options.body;

    const response = await fetch(`${base}${path}`, {
      ...options,
      headers,
      body: payload
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || "Request failed");
    }
    return response.json();
  }

  function isOnline() {
    return typeof navigator !== "undefined" && navigator.onLine;
  }

  async function loginUser(payload) {
    const response = await apiRequest("/api/auth/login", {
      method: "POST",
      body: payload
    });
    setAuth(response.user, response.token);
    return response.user;
  }

  async function fetchMe() {
    const token = getAuthToken();
    if (!token) return null;
    try {
      const response = await apiRequest("/api/me");
      setAuth(response.user, token);
      if (response.user?.name) {
        setStoredValue(storage.profileName, response.user.name);
      }
      return response.user;
    } catch (error) {
      removeStoredValue(storage.authToken);
      removeStoredValue(storage.authUser);
      return null;
    }
  }

  function getLocalPlans() {
    return parseJSON(getStoredValue(storage.localPlans, "[]"), []);
  }

  function saveLocalPlan(plan) {
    const plans = getLocalPlans();
    plans.unshift(plan);
    setStoredValue(storage.localPlans, JSON.stringify(plans.slice(0, 20)));
  }

  function queuePlan(plan) {
    const queued = parseJSON(getStoredValue(storage.queuedPlans, "[]"), []);
    queued.push(plan);
    setStoredValue(storage.queuedPlans, JSON.stringify(queued));
  }

  async function savePlan(plan) {
    const localPlan = { ...plan, id: plan.id || `local-${Date.now()}` };
    saveLocalPlan(localPlan);

    if (!isOnline() || !getAuthToken()) {
      queuePlan(localPlan);
      return localPlan;
    }

    try {
      const response = await apiRequest("/api/plans", {
        method: "POST",
        body: { plan: localPlan }
      });
      return response.plan;
    } catch (error) {
      queuePlan(localPlan);
      return localPlan;
    }
  }

  async function syncQueuedPlans() {
    const queued = parseJSON(getStoredValue(storage.queuedPlans, "[]"), []);
    if (!queued.length || !getAuthToken() || !isOnline()) return;

    const remaining = [];
    for (const plan of queued) {
      try {
        await apiRequest("/api/plans", {
          method: "POST",
          body: { plan }
        });
      } catch (error) {
        remaining.push(plan);
      }
    }
    setStoredValue(storage.queuedPlans, JSON.stringify(remaining));
  }

  async function fetchPlans() {
    if (getAuthToken() && isOnline()) {
      try {
        const response = await apiRequest("/api/plans");
        return response.plans || [];
      } catch (error) {
        return getLocalPlans();
      }
    }
    return getLocalPlans();
  }

  async function fetchTemplatesAdmin() {
    const response = await apiRequest("/api/templates");
    return response.templates || [];
  }

  async function fetchLibraryAdmin() {
    const response = await apiRequest("/api/library");
    return response.library || [];
  }

  async function createTemplate(payload) {
    const response = await apiRequest("/api/templates", {
      method: "POST",
      body: payload
    });
    return response.template;
  }

  async function createLibraryItem(payload) {
    const response = await apiRequest("/api/library", {
      method: "POST",
      body: payload
    });
    return response.item;
  }

  async function updateTemplate(id, payload) {
    const response = await apiRequest(`/api/templates/${id}`, {
      method: "PUT",
      body: payload
    });
    return response.template;
  }

  async function addTemplateReview(id, payload) {
    const response = await apiRequest(`/api/templates/${id}/reviews`, {
      method: "POST",
      body: payload
    });
    return response.template;
  }

  async function updateLibraryItem(id, payload) {
    const response = await apiRequest(`/api/library/${id}`, {
      method: "PUT",
      body: payload
    });
    return response.item;
  }

  async function deleteTemplate(id) {
    await apiRequest(`/api/templates/${id}`, { method: "DELETE" });
    return true;
  }

  async function deleteLibraryItem(id) {
    await apiRequest(`/api/library/${id}`, { method: "DELETE" });
    return true;
  }

  async function fetchUsers() {
    const response = await apiRequest("/api/users");
    return response.users || [];
  }

  async function updateUserRole(id, role) {
    const response = await apiRequest(`/api/users/${id}`, {
      method: "PUT",
      body: { role }
    });
    return response.user;
  }

  async function fetchAdminSummary() {
    const response = await apiRequest("/api/admin/summary");
    return response;
  }

  async function fetchAuditLog() {
    const response = await apiRequest("/api/admin/audit?limit=80");
    return response.audit || [];
  }

  async function downloadAuditExport(format) {
    const base = getApiBase();
    const token = getAuthToken();
    const response = await fetch(`${base}/api/admin/audit/export?format=${format}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!response.ok) throw new Error("Export failed");
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sagini-audit.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function fetchFeedbackInbox() {
    const response = await apiRequest("/api/feedback");
    return response.feedback || [];
  }

  function queueAnalytics(event) {
    const queue = parseJSON(getStoredValue(storage.analyticsQueue, "[]"), []);
    queue.push(event);
    setStoredValue(storage.analyticsQueue, JSON.stringify(queue));
  }

  function queueFeedback(entry) {
    const queue = parseJSON(getStoredValue(storage.feedbackQueue, "[]"), []);
    queue.push(entry);
    setStoredValue(storage.feedbackQueue, JSON.stringify(queue));
  }

  async function syncFeedbackQueue() {
    const queue = parseJSON(getStoredValue(storage.feedbackQueue, "[]"), []);
    if (!queue.length || !isOnline()) return;

    const remaining = [];
    for (const entry of queue) {
      try {
        await apiRequest("/api/feedback", {
          method: "POST",
          body: entry
        });
      } catch (error) {
        remaining.push(entry);
      }
    }
    setStoredValue(storage.feedbackQueue, JSON.stringify(remaining));
  }

  function trackEvent(name, data = {}) {
    const event = {
      name,
      data,
      timestamp: new Date().toISOString()
    };
    queueAnalytics(event);
    scheduleAnalyticsFlush();
  }

  async function flushAnalytics() {
    const queue = parseJSON(getStoredValue(storage.analyticsQueue, "[]"), []);
    if (!queue.length || !isOnline()) return;
    try {
      await apiRequest("/api/analytics", {
        method: "POST",
        body: { events: queue }
      });
      setStoredValue(storage.analyticsQueue, JSON.stringify([]));
    } catch (error) {
      // Keep queued if request fails.
    }
  }

  function scheduleAnalyticsFlush() {
    if (state.analyticsTimer) return;
    state.analyticsTimer = setTimeout(async () => {
      await flushAnalytics();
      state.analyticsTimer = null;
    }, 1200);
  }

  async function sendFeedback(message, rating) {
    if (!message) return { ok: false, error: "Message required" };
    if (!isOnline()) {
      queueFeedback({ message, rating });
      return { ok: false, error: "offline" };
    }

    try {
      await apiRequest("/api/feedback", {
        method: "POST",
        body: { message, rating }
      });
      return { ok: true };
    } catch (error) {
      queueFeedback({ message, rating });
      return { ok: false, error: error.message };
    }
  }

  async function loadTemplates() {
    let templates = [];
    if (isOnline()) {
      try {
        const response = await apiRequest("/api/templates");
        templates = Array.isArray(response.templates) ? response.templates : [];
      } catch (error) {
        templates = [];
      }
    }

    if (templates.length === 0) {
      try {
        const response = await fetch("data/cbc-templates.json");
        if (!response.ok) throw new Error("Failed to load templates");
        const data = await response.json();
        templates = Array.isArray(data) ? data : [];
      } catch (error) {
        templates = [];
      }
    }

    state.templates = templates;
    return templates;
  }

  async function loadLibrary() {
    let library = [];
    if (isOnline()) {
      try {
        const response = await apiRequest("/api/library");
        library = Array.isArray(response.library) ? response.library : [];
      } catch (error) {
        library = [];
      }
    }

    if (library.length === 0) {
      try {
        const response = await fetch("data/library.json");
        if (!response.ok) throw new Error("Failed to load library");
        const data = await response.json();
        library = Array.isArray(data) ? data : [];
      } catch (error) {
        library = [];
      }
    }

    state.library = library;
    return library;
  }

  function populateOptions(listElement, items) {
    if (!listElement) return;
    listElement.innerHTML = "";
    items.forEach((item) => {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dropdown-option";
      button.setAttribute("role", "option");
      button.textContent = item.label;
      button.dataset.value = item.value;
      button.addEventListener("click", () => item.onSelect(item.value));
      li.appendChild(button);
      listElement.appendChild(li);
    });
  }

  function parseLines(value) {
    if (!value) return [];
    return value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function isValidUrl(value) {
    return /^https?:\/\//i.test((value || "").trim());
  }

  function hasValidCitation(payload) {
    if (payload.url && isValidUrl(payload.url)) return true;
    const citations = Array.isArray(payload.citations) ? payload.citations : [];
    return citations.some((citation) => isValidUrl(citation));
  }

  function buildReviewThread(reviews, options = {}) {
    if (!reviews || reviews.length === 0) return null;
    const container = document.createElement("div");
    container.className = "review-thread";

    const title = document.createElement("strong");
    title.textContent = "Review thread";
    container.appendChild(title);

    reviews.forEach((review) => {
      const item = document.createElement("div");
      item.className = "review-item";
      const meta = document.createElement("div");
      meta.className = "template-meta";
      const reviewer = review.reviewerName || "Admin";
      meta.textContent = `${reviewer} · ${review.status || "note"} · ${formatDate(review.createdAt)}`;
      const text = document.createElement("div");
      text.textContent = review.comment || "No comment provided.";
      item.appendChild(meta);
      item.appendChild(text);

      const replies = document.createElement("div");
      replies.className = "review-replies";
      (review.replies || []).forEach((reply) => {
        const replyItem = document.createElement("div");
        replyItem.className = "review-reply";
        const replyMeta = document.createElement("div");
        replyMeta.className = "template-meta";
        replyMeta.textContent = `${reply.authorName || "Agent"} · ${formatDate(reply.createdAt)}`;
        const replyText = document.createElement("div");
        replyText.textContent = reply.message || "—";
        replyItem.appendChild(replyMeta);
        replyItem.appendChild(replyText);
        replies.appendChild(replyItem);
      });
      item.appendChild(replies);

      if (options.allowReply && typeof options.onReply === "function") {
        const replyForm = document.createElement("div");
        replyForm.className = "review-reply-form";

        const replyInput = document.createElement("textarea");
        replyInput.className = "feedback-textarea";
        replyInput.rows = 2;
        replyInput.placeholder = "Reply to this review";

        const replyButton = document.createElement("button");
        replyButton.className = "mini-button";
        replyButton.textContent = "Send reply";
        replyButton.addEventListener("click", () => {
          const message = replyInput.value.trim();
          if (!message) return;
          options.onReply(review.id, message);
        });

        replyForm.appendChild(replyInput);
        replyForm.appendChild(replyButton);
        item.appendChild(replyForm);
      }
      container.appendChild(item);
    });

    return container;
  }

  function buildInlineReviewPanel({ status, onSubmit }) {
    const reviewPanel = document.createElement("div");
    reviewPanel.className = "review-panel";

    const reviewInput = document.createElement("textarea");
    reviewInput.className = "feedback-textarea";
    reviewInput.placeholder = "Review comment for agent";
    reviewInput.rows = 2;

    const statusSelect = document.createElement("select");
    statusSelect.className = "input-field";
    ["draft", "pending", "published", "archived"].forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      if (status === value) option.selected = true;
      statusSelect.appendChild(option);
    });

    const submitButton = document.createElement("button");
    submitButton.className = "mini-button";
    submitButton.textContent = "Submit review";
    submitButton.addEventListener("click", () => {
      onSubmit(reviewInput.value.trim(), statusSelect.value);
    });

    reviewPanel.appendChild(reviewInput);
    reviewPanel.appendChild(statusSelect);
    reviewPanel.appendChild(submitButton);
    return reviewPanel;
  }

  function getTemplateDiffFields() {
    return [
      { key: "grade", label: "Grade" },
      { key: "subject", label: "Subject" },
      { key: "strand", label: "Strand" },
      { key: "subStrand", label: "Sub-strand" },
      { key: "topic", label: "Topic" },
      { key: "subtopic", label: "Sub-topic" },
      { key: "learningOutcomes", label: "Learning outcomes", type: "list" },
      { key: "keyInquiryQuestions", label: "Key inquiry questions", type: "list" },
      { key: "coreCompetencies", label: "Core competencies", type: "list" },
      { key: "values", label: "Values", type: "list" },
      { key: "resources", label: "Resources", type: "list" },
      { key: "learningActivities", label: "Learning activities", type: "list" },
      { key: "assessment", label: "Assessment", type: "list" },
      { key: "extendedActivity", label: "Extended activity", type: "list" },
      { key: "status", label: "Status" }
    ];
  }

  function getLibraryDiffFields() {
    return [
      { key: "title", label: "Title" },
      { key: "summary", label: "Summary" },
      { key: "subject", label: "Subject" },
      { key: "grade", label: "Grade" },
      { key: "type", label: "Type" },
      { key: "url", label: "URL" },
      { key: "tags", label: "Tags", type: "list" },
      { key: "citations", label: "Citations", type: "list" },
      { key: "status", label: "Status" }
    ];
  }

  function formatDiffValue(value) {
    if (Array.isArray(value)) return value.join(", ");
    return value || "—";
  }

  function diffList(currentValue, previousValue) {
    const current = Array.isArray(currentValue) ? currentValue : [];
    const previous = Array.isArray(previousValue) ? previousValue : [];
    const added = current.filter((item) => !previous.includes(item));
    const removed = previous.filter((item) => !current.includes(item));
    if (!added.length && !removed.length) return null;
    return { added, removed };
  }

  function computeDiffEntries(current, previous, fields) {
    const entries = [];
    fields.forEach((field) => {
      const currentValue = current[field.key];
      const previousValue = previous[field.key];
      if (field.type === "list") {
        const listDiff = diffList(currentValue, previousValue);
        if (listDiff) {
          entries.push({
            label: field.label,
            type: "list",
            added: listDiff.added,
            removed: listDiff.removed
          });
        }
        return;
      }
      if (formatDiffValue(currentValue) !== formatDiffValue(previousValue)) {
        entries.push({
          label: field.label,
          type: "text",
          before: formatDiffValue(previousValue),
          after: formatDiffValue(currentValue)
        });
      }
    });
    return entries;
  }

  function buildHistoryPanel({ current, history, diffFields, onRollback }) {
    const panel = document.createElement("div");
    panel.className = "history-panel";

    const title = document.createElement("strong");
    title.textContent = "Version history";
    panel.appendChild(title);

    const controls = document.createElement("div");
    controls.className = "history-controls";

    const select = document.createElement("select");
    select.className = "input-field";
    history.forEach((entry) => {
      const option = document.createElement("option");
      option.value = entry.id;
      option.textContent = `v${entry.version} · ${formatDate(entry.updatedAt)}`;
      select.appendChild(option);
    });

    const diffButton = document.createElement("button");
    diffButton.className = "mini-button";
    diffButton.textContent = "View diff";

    const rollbackButton = document.createElement("button");
    rollbackButton.className = "mini-button";
    rollbackButton.textContent = "Rollback";
    rollbackButton.addEventListener("click", () => onRollback(select.value));

    const diffOutput = document.createElement("div");
    diffOutput.className = "diff-output";

    diffButton.addEventListener("click", () => {
      const entry = history.find((item) => item.id === select.value);
      if (!entry) return;
      const diffs = computeDiffEntries(current, entry.snapshot || {}, diffFields);
      diffOutput.innerHTML = "";
      if (!diffs.length) {
        diffOutput.textContent = "No differences for this version.";
        return;
      }
      diffs.forEach((diff) => {
        const row = document.createElement("div");
        row.className = "diff-row";

        const label = document.createElement("div");
        label.className = "diff-label";
        label.textContent = diff.label;

        const before = document.createElement("div");
        before.className = "diff-before";

        const after = document.createElement("div");
        after.className = "diff-after";

        if (diff.type === "list") {
          before.textContent = diff.removed.length
            ? `Removed: ${diff.removed.join(", ")}`
            : "Removed: —";
          after.textContent = diff.added.length
            ? `Added: ${diff.added.join(", ")}`
            : "Added: —";
          before.classList.add("diff-removed");
          after.classList.add("diff-added");
        } else {
          before.textContent = diff.before;
          after.textContent = diff.after;
          before.classList.add("diff-changed");
          after.classList.add("diff-changed");
        }

        row.appendChild(label);
        row.appendChild(before);
        row.appendChild(after);
        diffOutput.appendChild(row);
      });
    });

    controls.appendChild(select);
    controls.appendChild(diffButton);
    controls.appendChild(rollbackButton);
    panel.appendChild(controls);
    panel.appendChild(diffOutput);
    return panel;
  }

  function formatDate(value) {
    if (!value) return "";
    try {
      return new Date(value).toLocaleDateString();
    } catch (error) {
      return "";
    }
  }

  function serializeTemplateForm(form) {
    const payload = {};
    if (!form) return payload;
    const fields = form.querySelectorAll("[data-field]");
    fields.forEach((field) => {
      const key = field.dataset.field;
      if (!key) return;
      if (field.dataset.type === "list") {
        payload[key] = parseLines(field.value);
      } else {
        payload[key] = field.value.trim();
      }
    });
    return payload;
  }

  function fillTemplateForm(form, template) {
    if (!form || !template) return;
    const fields = form.querySelectorAll("[data-field]");
    fields.forEach((field) => {
      const key = field.dataset.field;
      if (!key) return;
      if (field.dataset.type === "list") {
        field.value = Array.isArray(template[key]) ? template[key].join("\n") : "";
      } else {
        field.value = template[key] || "";
      }
    });
    form.dataset.editingId = template.id;
  }

  function clearTemplateForm(form) {
    if (!form) return;
    form.querySelectorAll("[data-field]").forEach((field) => {
      field.value = "";
    });
    form.dataset.editingId = "";
  }

  function fillLibraryForm(form, item) {
    if (!form || !item) return;
    form.querySelectorAll("[data-field]").forEach((field) => {
      const key = field.dataset.field;
      if (!key) return;
      if (field.dataset.type === "list") {
        field.value = Array.isArray(item[key]) ? item[key].join("\n") : "";
      } else {
        field.value = item[key] || "";
      }
    });
    form.dataset.editingId = item.id;
  }

  function clearLibraryForm(form) {
    if (!form) return;
    form.querySelectorAll("[data-field]").forEach((field) => {
      field.value = "";
    });
    form.dataset.editingId = "";
  }

  function statusClass(status) {
    switch ((status || "").toLowerCase()) {
      case "published":
        return "success";
      case "pending":
        return "warning";
      case "archived":
        return "danger";
      default:
        return "";
    }
  }

  function buildPlanFromTemplate(formData) {
    const template = state.templates.find((item) => item.id === formData.templateId);
    const fallbackTopic = formData.topic || "Learning topic";
    const fallbackSubtopic = formData.subtopic || formData.topic || "Lesson focus";
    const plan = {
      id: null,
      grade: formData.grade || template?.grade || "Grade",
      subject: formData.subject || template?.subject || "Subject",
      strand: template?.strand || "N/A",
      subStrand: template?.subStrand || "N/A",
      topic: formData.topic || template?.topic || fallbackTopic,
      subtopic: formData.subtopic || template?.subtopic || fallbackSubtopic,
      learningOutcomes:
        template?.learningOutcomes || [
          `Describe key ideas about ${fallbackSubtopic}.`,
          `Link ${fallbackSubtopic} to daily life examples.`
        ],
      keyInquiryQuestions:
        template?.keyInquiryQuestions || [`What should learners know about ${fallbackSubtopic}?`],
      coreCompetencies: template?.coreCompetencies || ["Communication and Collaboration"],
      values: template?.values || ["Respect", "Responsibility"],
      resources: template?.resources || ["Local materials and charts"],
      learningActivities:
        template?.learningActivities || [
          `Teacher-led introduction using local examples of ${fallbackTopic}.`,
          "Learners discuss in pairs and share observations.",
          "Quick recap and learner questions."
        ],
      assessment:
        template?.assessment || ["Observation checklist and quick oral questions."],
      extendedActivity:
        template?.extendedActivity || ["Learners practice at home and share feedback."],
      templateId: template?.id || null,
      createdAt: new Date().toISOString()
    };
    return plan;
  }

  function renderList(listElement, items) {
    if (!listElement) return;
    listElement.innerHTML = "";
    if (!items || items.length === 0) {
      listElement.innerHTML = "<li>N/A</li>";
      return;
    }
    items.forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item;
      listElement.appendChild(li);
    });
  }

  function updateSyncPill(element, text) {
    if (!element) return;
    element.textContent = text;
    element.classList.remove("is-online", "is-offline");
    element.classList.add(text === "Online" ? "is-online" : "is-offline");
  }

  function refreshSyncIndicators() {
    updateSyncPill(document.getElementById("sync-pill"), isOnline() ? "Online" : "Offline");
    updateSyncPill(document.getElementById("sync-status"), isOnline() ? "Online" : "Offline");
  }

  function updateAuthCard() {
    const authStatus = document.getElementById("auth-status");
    const authAction = document.getElementById("auth-action");
    const welcomeTitle = document.getElementById("welcome-title");

    if (welcomeTitle) {
      const displayName = state.user?.name || getStoredValue(storage.profileName, "Chris");
      welcomeTitle.textContent = `Welcome back, ${displayName}`;
    }

    refreshSyncIndicators();

    if (authStatus) {
      authStatus.textContent = state.user
        ? `Signed in as ${state.user.name || state.user.email} · ${getUserRole()}`
        : "Not signed in";
    }

    if (authAction) {
      if (state.user) {
        authAction.textContent = "Sign out";
        authAction.onclick = () => {
          removeStoredValue(storage.authToken);
          removeStoredValue(storage.authUser);
          state.user = null;
          updateAuthCard();
        };
      } else {
        authAction.textContent = "Sign in";
        authAction.onclick = () => {
          window.location.href = "login.html";
        };
      }
    }

    applyRoleVisibility();
  }

  function setupDropdown(toggle, dropdown, onOpen) {
    if (!toggle || !dropdown) return;

    const open = () => {
      dropdown.classList.add("is-open");
      dropdown.setAttribute("aria-hidden", "false");
      toggle.setAttribute("aria-expanded", "true");
      if (onOpen) onOpen();
    };

    const close = () => {
      dropdown.classList.remove("is-open");
      dropdown.setAttribute("aria-hidden", "true");
      toggle.setAttribute("aria-expanded", "false");
    };

    toggle.addEventListener("click", () => {
      if (dropdown.classList.contains("is-open")) {
        close();
      } else {
        open();
      }
    });

    document.addEventListener("click", (event) => {
      const isClickInside = dropdown.contains(event.target) || toggle.contains(event.target);
      if (!isClickInside) close();
    });

    return { open, close };
  }

  function initHome() {
    const form = document.getElementById("lesson-form");
    if (!form) return;

    updateAuthCard();

    const templateInput = document.getElementById("template");
    const templateToggle = document.getElementById("template-toggle");
    const templateDropdown = document.getElementById("template-dropdown");
    const templateOptions = document.getElementById("template-options");

    const subjectInput = document.getElementById("subject");
    const subjectToggle = document.getElementById("subject-toggle");
    const subjectDropdown = document.getElementById("subject-dropdown");
    const subjectOptions = document.getElementById("subject-options");

    const templateControls = setupDropdown(templateToggle, templateDropdown);
    const subjectControls = setupDropdown(subjectToggle, subjectDropdown);

    if (templateInput) {
      templateInput.addEventListener("input", () => {
        templateInput.dataset.templateId = "";
      });
      if (templateControls?.open) {
        templateInput.addEventListener("focus", templateControls.open);
      }
    }

    if (subjectInput && subjectControls?.open) {
      subjectInput.addEventListener("focus", subjectControls.open);
    }

    const publishedTemplates = state.templates.filter(
      (template) => !template.status || template.status === "published"
    );
    const templateItems = publishedTemplates.map((template) => ({
      label: `${template.grade} · ${template.subject} · ${template.topic}`,
      value: template.id,
      onSelect: (value) => {
        const chosen = publishedTemplates.find((item) => item.id === value);
        if (!chosen) return;
        templateInput.value = `${chosen.grade} · ${chosen.subject} · ${chosen.topic}`;
        templateInput.dataset.templateId = chosen.id;
        if (document.getElementById("grade")) document.getElementById("grade").value = chosen.grade;
        if (subjectInput) subjectInput.value = chosen.subject;
        if (document.getElementById("topic")) document.getElementById("topic").value = chosen.topic;
        if (document.getElementById("subtopic")) document.getElementById("subtopic").value = chosen.subtopic;
        if (templateControls) templateControls.close();
      }
    }));
    populateOptions(templateOptions, templateItems);

    const subjectSet = new Set(publishedTemplates.map((template) => template.subject));
    const fallbackSubjects = [
      "English Activities",
      "Environmental Activities",
      "Science & Technology",
      "Mathematics",
      "Kiswahili Mazoezi ya Lugha",
      "Creative Arts & Indigenous Languages Activities"
    ];
    const subjects = subjectSet.size ? Array.from(subjectSet) : fallbackSubjects;
    const subjectItems = subjects.map((subject) => ({
      label: subject,
      value: subject,
      onSelect: (value) => {
        if (subjectInput) subjectInput.value = value;
        if (subjectControls) subjectControls.close();
      }
    }));
    populateOptions(subjectOptions, subjectItems);

    const errorBox = document.getElementById("form-error");
    const fields = [
      { id: "grade", label: "Grade" },
      { id: "subject", label: "Subject" },
      { id: "topic", label: "Topic" },
      { id: "subtopic", label: "Sub-topic" }
    ];

    const inputs = fields.map((field) => document.getElementById(field.id)).filter(Boolean);
    inputs.forEach((input) => {
      input.addEventListener("input", () => {
        input.classList.remove("is-error");
        if (errorBox) errorBox.classList.remove("is-visible");
      });
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const missing = [];
      fields.forEach((field) => {
        const input = document.getElementById(field.id);
        if (!input || !input.value.trim()) {
          missing.push(field.label);
          if (input) input.classList.add("is-error");
        } else if (input) {
          input.classList.remove("is-error");
        }
      });

      if (missing.length > 0) {
        if (errorBox) {
          errorBox.textContent = `Please fill in: ${missing.join(", ")}.`;
          errorBox.classList.add("is-visible");
        }
        return;
      }

      if (errorBox) {
        errorBox.classList.remove("is-visible");
      }

      const templateId = templateInput?.dataset?.templateId || null;

      const lesson = buildPlanFromTemplate({
        templateId,
        grade: document.getElementById("grade").value.trim(),
        subject: document.getElementById("subject").value.trim(),
        topic: document.getElementById("topic").value.trim(),
        subtopic: document.getElementById("subtopic").value.trim()
      });

      setStoredValue(storage.lastLesson, JSON.stringify(lesson));
      const savedPlan = await savePlan(lesson);
      trackEvent("plan_generate", { subject: lesson.subject, templateId: lesson.templateId });

      const params = new URLSearchParams({
        planId: savedPlan.id || "",
        grade: lesson.grade,
        subject: lesson.subject,
        topic: lesson.topic,
        subtopic: lesson.subtopic
      }).toString();
      window.location.href = `lesson-plan.html?${params}`;
    });
  }

  function initProfile() {
    const profileForm = document.getElementById("profile-form");
    const personalForm = document.getElementById("personal-form");
    if (!profileForm && !personalForm) return;

    const nameInput = document.getElementById("profile-name");
    const emailInput = document.getElementById("profile-email");
    const subjectsInput = document.getElementById("subjects-taught");
    const classSizeInput = document.getElementById("class-size");
    const teachingStyleInput = document.getElementById("teaching-style");

    if (nameInput) nameInput.value = getStoredValue(storage.profileName);
    if (emailInput) emailInput.value = getStoredValue(storage.profileEmail);
    if (subjectsInput) subjectsInput.value = getStoredValue(storage.subjects);
    if (classSizeInput) classSizeInput.value = getStoredValue(storage.classSize);
    if (teachingStyleInput) teachingStyleInput.value = getStoredValue(storage.teachingStyle);

    if (profileForm) {
      profileForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (nameInput) setStoredValue(storage.profileName, nameInput.value.trim());
        if (emailInput) setStoredValue(storage.profileEmail, emailInput.value.trim());
        trackEvent("profile_save", { section: "account" });
      });
    }

    if (personalForm) {
      personalForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (subjectsInput) setStoredValue(storage.subjects, subjectsInput.value.trim());
        if (classSizeInput) setStoredValue(storage.classSize, classSizeInput.value.trim());
        if (teachingStyleInput) setStoredValue(storage.teachingStyle, teachingStyleInput.value.trim());
        trackEvent("profile_save", { section: "personal" });
      });
    }
  }

  async function initRecents() {
    const list = document.getElementById("recents-list");
    const empty = document.getElementById("recents-empty");
    if (!list) return;

    const plans = await fetchPlans();
    list.innerHTML = "";
    if (!plans.length) {
      if (empty) empty.style.display = "block";
      return;
    }
    if (empty) empty.style.display = "none";

    plans.slice(0, 6).forEach((plan) => {
      const li = document.createElement("li");
      const anchor = document.createElement("a");
      anchor.href = `lesson-plan.html?planId=${plan.id || ""}&grade=${encodeURIComponent(
        plan.grade || ""
      )}&subject=${encodeURIComponent(plan.subject || "")}&topic=${encodeURIComponent(
        plan.topic || ""
      )}&subtopic=${encodeURIComponent(plan.subtopic || "")}`;
      anchor.textContent = `${plan.grade} ${plan.subject} - ${plan.subtopic || plan.topic}`;
      li.appendChild(anchor);
      list.appendChild(li);
    });
  }

  async function initSettings() {
    const syncStatus = document.getElementById("sync-status");
    const apiBaseInput = document.getElementById("api-base");
    const saveSettingsButton = document.getElementById("save-settings");
    const signoutButton = document.getElementById("signout-button");
    const statusText = document.getElementById("settings-status");
    const feedbackForm = document.getElementById("feedback-form");
    const feedbackMessage = document.getElementById("feedback-message");
    const feedbackRating = document.getElementById("feedback-rating");
    const feedbackStatus = document.getElementById("feedback-status");

    if (syncStatus) {
      updateSyncPill(syncStatus, isOnline() ? "Online" : "Offline");
    }

    if (apiBaseInput) {
      apiBaseInput.value = getApiBase();
    }

    if (saveSettingsButton) {
      saveSettingsButton.addEventListener("click", () => {
        if (apiBaseInput) {
          setStoredValue(storage.apiBase, apiBaseInput.value.trim() || API_DEFAULT);
        }
        if (statusText) {
          statusText.textContent = "Settings saved.";
        }
        trackEvent("settings_save", { apiBase: getApiBase() });
      });
    }

    if (signoutButton) {
      signoutButton.addEventListener("click", () => {
        removeStoredValue(storage.authToken);
        removeStoredValue(storage.authUser);
        state.user = null;
        if (statusText) {
          statusText.textContent = "Signed out.";
        }
        updateAuthCard();
      });
    }

    if (feedbackForm) {
      feedbackForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const message = feedbackMessage?.value?.trim();
        const rating = Number(feedbackRating?.value || 0);
        const result = await sendFeedback(message, rating);
        if (feedbackStatus) {
          feedbackStatus.textContent = result.ok
            ? "Thank you for the feedback."
            : "Feedback saved offline. We will send when online.";
        }
        if (result.ok) {
          if (feedbackMessage) feedbackMessage.value = "";
          if (feedbackRating) feedbackRating.value = "";
        }
        trackEvent("feedback_submit", { status: result.ok ? "sent" : "queued" });
      });
    }
  }

  function buildTemplateTitle(template) {
    return `${template.grade} ${template.subject} - ${template.topic}`;
  }

  function filterTemplateList(templates, query, status, ownerOnly) {
    return templates.filter((template) => {
      if (ownerOnly && template.createdBy !== state.user?.id) return false;
      if (status && status !== "all" && template.status !== status) return false;
      if (!query) return true;
      const haystack = [
        template.grade,
        template.subject,
        template.topic,
        template.subtopic,
        template.strand,
        template.subStrand
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query.toLowerCase());
    });
  }

  async function initTemplateManager({
    formId,
    listId,
    filterId,
    searchId,
    clearId,
    statusId,
    ownerOnly
  }) {
    const form = document.getElementById(formId);
    const list = document.getElementById(listId);
    const filter = document.getElementById(filterId);
    const search = document.getElementById(searchId);
    const clearButton = document.getElementById(clearId);
    const statusText = document.getElementById(statusId);
    if (!form || !list) return;

    let templates = [];

    const render = () => {
      const filtered = filterTemplateList(
        templates,
        search?.value || "",
        filter?.value || "all",
        ownerOnly
      );
      list.innerHTML = "";
      if (!filtered.length) {
        const empty = document.createElement("p");
        empty.className = "helper-text";
        empty.textContent = "No templates found.";
        list.appendChild(empty);
        return;
      }

      filtered.forEach((template) => {
        const item = document.createElement("div");
        item.className = "template-item";

        const header = document.createElement("div");
        header.className = "template-header";

        const titleBlock = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = buildTemplateTitle(template);
        const meta = document.createElement("div");
        meta.className = "template-meta";
        const author = template.authorName ? ` · ${template.authorName}` : "";
        meta.textContent = `${template.subtopic || "N/A"}${author}`;
        titleBlock.appendChild(title);
        titleBlock.appendChild(meta);

        const statusChip = document.createElement("span");
        statusChip.className = `chip ${statusClass(template.status)}`;
        statusChip.textContent = template.status || "draft";

        header.appendChild(titleBlock);
        header.appendChild(statusChip);

        const footer = document.createElement("div");
        footer.className = "button-group";

        const editButton = document.createElement("button");
        editButton.className = "mini-button";
        editButton.textContent = "Edit";
        editButton.addEventListener("click", () => {
          fillTemplateForm(form, template);
          if (statusText) statusText.textContent = `Editing ${template.topic}`;
        });
        footer.appendChild(editButton);

        const isOwner = template.createdBy === state.user?.id || isAdmin();

        if (isOwner) {
          const deleteButton = document.createElement("button");
          deleteButton.className = "mini-button";
          deleteButton.textContent = "Delete";
          deleteButton.addEventListener("click", async () => {
            if (!confirm("Delete this template?")) return;
            await deleteTemplate(template.id);
            templates = templates.filter((item) => item.id !== template.id);
            render();
            trackEvent("template_delete", { id: template.id });
          });
          footer.appendChild(deleteButton);
        }

        if (isAdmin()) {
          if (template.status !== "published") {
            const publishButton = document.createElement("button");
            publishButton.className = "mini-button";
            publishButton.textContent =
              template.status === "pending" ? "Approve" : "Publish";
            publishButton.addEventListener("click", async () => {
              const updated = await updateTemplate(template.id, { status: "published" });
              templates = templates.map((item) => (item.id === template.id ? updated : item));
              render();
              trackEvent("template_publish", { id: template.id });
            });
            footer.appendChild(publishButton);
          }

          const archiveButton = document.createElement("button");
          archiveButton.className = "mini-button";
          archiveButton.textContent = "Archive";
          archiveButton.addEventListener("click", async () => {
            const updated = await updateTemplate(template.id, { status: "archived" });
            templates = templates.map((item) => (item.id === template.id ? updated : item));
            render();
            trackEvent("template_archive", { id: template.id });
          });
          footer.appendChild(archiveButton);
        }

        if (isAgent() && !isAdmin() && template.status !== "pending") {
          const submitButton = document.createElement("button");
          submitButton.className = "mini-button";
          submitButton.textContent = "Submit";
          submitButton.addEventListener("click", async () => {
            const updated = await updateTemplate(template.id, { status: "pending" });
            templates = templates.map((item) => (item.id === template.id ? updated : item));
            render();
            trackEvent("template_submit", { id: template.id });
          });
          footer.appendChild(submitButton);
        }

        const info = document.createElement("div");
        info.className = "template-meta";
        const versionLabel = template.version ? `v${template.version}` : "v1";
        info.textContent = `Updated ${formatDate(template.updatedAt)} · ${versionLabel} · ${template.strand || "N/A"}`;

        item.appendChild(header);
        item.appendChild(info);
        const reviewThread = buildReviewThread(template.reviews || [], {
          allowReply: isAgent() && !isAdmin(),
          onReply: async (reviewId, message) => {
            const updated = await apiRequest(
              `/api/templates/${template.id}/reviews/${reviewId}/replies`,
              { method: "POST", body: { message } }
            );
            templates = templates.map((item) =>
              item.id === template.id ? updated.template : item
            );
            render();
            trackEvent("template_reply", { id: template.id });
          }
        });
        if (reviewThread) item.appendChild(reviewThread);

        if (isAdmin()) {
          const reviewPanel = buildInlineReviewPanel({
            status: template.status,
            onSubmit: async (comment, status) => {
              const updated = await addTemplateReview(template.id, { comment, status });
              templates = templates.map((item) => (item.id === template.id ? updated : item));
              render();
              trackEvent("template_review", { id: template.id });
            }
          });
          item.appendChild(reviewPanel);
        }

        if (isAdmin() && template.history && template.history.length) {
          const historyPanel = buildHistoryPanel({
            current: template,
            history: template.history,
            diffFields: getTemplateDiffFields(),
            onRollback: async (historyId) => {
              const updated = await apiRequest(`/api/templates/${template.id}/rollback`, {
                method: "POST",
                body: { historyId }
              });
              templates = templates.map((item) =>
                item.id === template.id ? updated.template : item
              );
              render();
              trackEvent("template_rollback", { id: template.id });
            }
          });
          item.appendChild(historyPanel);
        }
        item.appendChild(footer);
        list.appendChild(item);
      });
    };

    const reload = async () => {
      try {
        templates = await fetchTemplatesAdmin();
        render();
      } catch (error) {
        if (statusText) statusText.textContent = "Unable to load templates.";
      }
    };

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const payload = serializeTemplateForm(form);
      if (!payload.grade || !payload.subject || !payload.topic) {
        if (statusText) {
          statusText.textContent = "Grade, subject, and topic are required.";
        }
        return;
      }

      try {
        if (form.dataset.editingId) {
          const updated = await updateTemplate(form.dataset.editingId, payload);
          templates = templates.map((item) => (item.id === updated.id ? updated : item));
          if (statusText) statusText.textContent = "Template updated.";
          trackEvent("template_update", { id: updated.id });
        } else {
          const created = await createTemplate(payload);
          templates.unshift(created);
          if (statusText) statusText.textContent = "Template created.";
          trackEvent("template_create", { id: created.id });
        }
        clearTemplateForm(form);
        render();
      } catch (error) {
        if (statusText) statusText.textContent = error.message || "Save failed.";
      }
    });

    if (clearButton) {
      clearButton.addEventListener("click", () => {
        clearTemplateForm(form);
        if (statusText) statusText.textContent = "Form cleared.";
      });
    }

    if (search) {
      search.addEventListener("input", render);
    }

    if (filter) {
      filter.addEventListener("change", render);
    }

    await reload();
  }

  function filterLibraryList(items, query, type, ownerOnly) {
    return items.filter((item) => {
      if (ownerOnly && item.createdBy !== state.user?.id) return false;
      if (type && type !== "all" && item.type !== type) return false;
      if (!query) return true;
      const haystack = [
        item.title,
        item.summary,
        item.subject,
        item.grade,
        item.tags?.join(" ")
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query.toLowerCase());
    });
  }

  async function initLibraryManager({
    formId,
    listId,
    filterId,
    searchId,
    clearId,
    statusId,
    ownerOnly
  }) {
    const form = document.getElementById(formId);
    const list = document.getElementById(listId);
    const filter = document.getElementById(filterId);
    const search = document.getElementById(searchId);
    const clearButton = document.getElementById(clearId);
    const statusText = document.getElementById(statusId);
    if (!form || !list) return;

    let items = [];

    const render = () => {
      const filtered = filterLibraryList(items, search?.value || "", filter?.value || "all", ownerOnly);
      list.innerHTML = "";
      if (!filtered.length) {
        list.innerHTML = "<p class=\"helper-text\">No library items found.</p>";
        return;
      }

      filtered.forEach((item) => {
        const card = document.createElement("div");
        card.className = "template-item";

        const header = document.createElement("div");
        header.className = "template-header";

        const titleBlock = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = item.title;
        const meta = document.createElement("div");
        meta.className = "template-meta";
        const author = item.authorName ? ` · ${item.authorName}` : "";
        const versionLabel = item.version ? `v${item.version}` : "v1";
        meta.textContent = `${item.subject || "N/A"} · ${item.grade || "All"} · ${item.type || "Resource"} · ${versionLabel}${author}`;
        titleBlock.appendChild(title);
        titleBlock.appendChild(meta);

        const statusChip = document.createElement("span");
        statusChip.className = `chip ${statusClass(item.status)}`;
        statusChip.textContent = item.status || "draft";

        header.appendChild(titleBlock);
        header.appendChild(statusChip);

        const summary = document.createElement("div");
        summary.className = "template-meta";
        summary.textContent = item.summary || "No summary provided.";

        const citations = document.createElement("div");
        citations.className = "template-meta";
        citations.textContent = item.citations?.length
          ? `Sources: ${item.citations.join("; ")}`
          : "Sources: N/A";

        const footer = document.createElement("div");
        footer.className = "button-group";

        const editButton = document.createElement("button");
        editButton.className = "mini-button";
        editButton.textContent = "Edit";
        editButton.addEventListener("click", () => {
          fillLibraryForm(form, item);
          if (statusText) statusText.textContent = `Editing ${item.title}`;
        });
        footer.appendChild(editButton);

        const isOwner = item.createdBy === state.user?.id || isAdmin();
        if (isOwner) {
          const deleteButton = document.createElement("button");
          deleteButton.className = "mini-button";
          deleteButton.textContent = "Delete";
          deleteButton.addEventListener("click", async () => {
            if (!confirm("Delete this library item?")) return;
            await deleteLibraryItem(item.id);
            items = items.filter((entry) => entry.id !== item.id);
            render();
            trackEvent("library_delete", { id: item.id });
          });
          footer.appendChild(deleteButton);
        }

        if (isAdmin()) {
          if (item.status !== "published") {
            const publishButton = document.createElement("button");
            publishButton.className = "mini-button";
            publishButton.textContent =
              item.status === "pending" ? "Approve" : "Publish";
            publishButton.addEventListener("click", async () => {
              const updated = await updateLibraryItem(item.id, { status: "published" });
              items = items.map((entry) => (entry.id === item.id ? updated : entry));
              render();
              trackEvent("library_publish", { id: item.id });
            });
            footer.appendChild(publishButton);
          }

          const archiveButton = document.createElement("button");
          archiveButton.className = "mini-button";
          archiveButton.textContent = "Archive";
          archiveButton.addEventListener("click", async () => {
            const updated = await updateLibraryItem(item.id, { status: "archived" });
            items = items.map((entry) => (entry.id === item.id ? updated : entry));
            render();
            trackEvent("library_archive", { id: item.id });
          });
          footer.appendChild(archiveButton);
        }

        if (isAgent() && !isAdmin() && item.status !== "pending") {
          const submitButton = document.createElement("button");
          submitButton.className = "mini-button";
          submitButton.textContent = "Submit";
          submitButton.addEventListener("click", async () => {
            const updated = await updateLibraryItem(item.id, { status: "pending" });
            items = items.map((entry) => (entry.id === item.id ? updated : entry));
            render();
            trackEvent("library_submit", { id: item.id });
          });
          footer.appendChild(submitButton);
        }

        const info = document.createElement("div");
        info.className = "template-meta";
        info.textContent = item.url ? `Link: ${item.url}` : "Link: N/A";

        card.appendChild(header);
        card.appendChild(summary);
        card.appendChild(citations);
        card.appendChild(info);

        const reviewThread = buildReviewThread(item.reviews || [], {
          allowReply: isAgent() && !isAdmin(),
          onReply: async (reviewId, message) => {
            const updated = await apiRequest(
              `/api/library/${item.id}/reviews/${reviewId}/replies`,
              { method: "POST", body: { message } }
            );
            items = items.map((entry) => (entry.id === item.id ? updated.item : entry));
            render();
            trackEvent("library_reply", { id: item.id });
          }
        });
        if (reviewThread) card.appendChild(reviewThread);

        if (isAdmin()) {
          const reviewPanel = buildInlineReviewPanel({
            status: item.status,
            onSubmit: async (comment, status) => {
              const updated = await apiRequest(`/api/library/${item.id}/reviews`, {
                method: "POST",
                body: { comment, status }
              });
              items = items.map((entry) => (entry.id === item.id ? updated.item : entry));
              render();
              trackEvent("library_review", { id: item.id });
            }
          });
          card.appendChild(reviewPanel);
        }

        if (isAdmin() && item.history && item.history.length) {
          const historyPanel = buildHistoryPanel({
            current: item,
            history: item.history,
            diffFields: getLibraryDiffFields(),
            onRollback: async (historyId) => {
              const updated = await apiRequest(`/api/library/${item.id}/rollback`, {
                method: "POST",
                body: { historyId }
              });
              items = items.map((entry) => (entry.id === item.id ? updated.item : entry));
              render();
              trackEvent("library_rollback", { id: item.id });
            }
          });
          card.appendChild(historyPanel);
        }
        card.appendChild(footer);
        list.appendChild(card);
      });
    };

    const reload = async () => {
      try {
        items = await fetchLibraryAdmin();
        render();
      } catch (error) {
        if (statusText) statusText.textContent = "Unable to load library.";
      }
    };

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const payload = serializeTemplateForm(form);
      if (!payload.title || !payload.subject) {
        if (statusText) statusText.textContent = "Title and subject are required.";
        return;
      }

      if (payload.url && !isValidUrl(payload.url)) {
        if (statusText) statusText.textContent = "Source URL must start with http or https.";
        return;
      }

      if ((payload.status || "draft") === "published") {
        if (!payload.summary) {
          if (statusText) statusText.textContent = "Summary is required to publish.";
          return;
        }
        if (!hasValidCitation(payload)) {
          if (statusText) statusText.textContent = "Add at least one valid citation URL.";
          return;
        }
      }

      try {
        if (form.dataset.editingId) {
          const updated = await updateLibraryItem(form.dataset.editingId, payload);
          items = items.map((entry) => (entry.id === updated.id ? updated : entry));
          if (statusText) statusText.textContent = "Library item updated.";
          trackEvent("library_update", { id: updated.id });
        } else {
          const created = await createLibraryItem(payload);
          items.unshift(created);
          if (statusText) statusText.textContent = "Library item created.";
          trackEvent("library_create", { id: created.id });
        }
        clearLibraryForm(form);
        render();
      } catch (error) {
        if (statusText) statusText.textContent = error.message || "Save failed.";
      }
    });

    if (clearButton) {
      clearButton.addEventListener("click", () => {
        clearLibraryForm(form);
        if (statusText) statusText.textContent = "Form cleared.";
      });
    }

    if (search) {
      search.addEventListener("input", render);
    }

    if (filter) {
      filter.addEventListener("change", render);
    }

    await reload();
  }

  async function initAdmin() {
    const accessNote = document.getElementById("admin-access-note");
    if (!accessNote) return;

    if (!getAuthToken()) {
      accessNote.textContent = "Sign in as an admin to access this console.";
      return;
    }

    if (!isAdmin()) {
      accessNote.textContent = "You do not have admin access.";
      return;
    }

    accessNote.textContent = "";

    try {
      const summary = await fetchAdminSummary();
      const countUsers = document.getElementById("admin-count-users");
      const countTemplates = document.getElementById("admin-count-templates");
      const countLibrary = document.getElementById("admin-count-library");
      const countPlans = document.getElementById("admin-count-plans");
      const countFeedback = document.getElementById("admin-count-feedback");

      if (countUsers) countUsers.textContent = summary.users ?? 0;
      if (countTemplates) countTemplates.textContent = summary.templates ?? 0;
      if (countLibrary) countLibrary.textContent = summary.library ?? 0;
      if (countPlans) countPlans.textContent = summary.plans ?? 0;
      if (countFeedback) countFeedback.textContent = summary.feedback ?? 0;
    } catch (error) {
      // Skip summary errors.
    }

    await initTemplateManager({
      formId: "admin-template-form",
      listId: "admin-template-list",
      filterId: "admin-template-filter",
      searchId: "admin-template-search",
      clearId: "admin-template-clear",
      statusId: "admin-template-status",
      ownerOnly: false
    });

    await initLibraryManager({
      formId: "admin-library-form",
      listId: "admin-library-list",
      filterId: "admin-library-filter",
      searchId: "admin-library-search",
      clearId: "admin-library-clear",
      statusId: "admin-library-status",
      ownerOnly: false
    });

    const userList = document.getElementById("admin-user-list");
    if (userList) {
      try {
        const users = await fetchUsers();
        userList.innerHTML = "";
        users.forEach((user) => {
          const item = document.createElement("div");
          item.className = "user-item";

          const header = document.createElement("div");
          header.className = "user-header";

          const name = document.createElement("strong");
          name.textContent = user.name || "User";
          const meta = document.createElement("div");
          meta.className = "template-meta";
          meta.textContent = user.email;

          const info = document.createElement("div");
          info.appendChild(name);
          info.appendChild(meta);

          const actions = document.createElement("div");
          actions.className = "button-group";

          const select = document.createElement("select");
          select.className = "input-field";
          ["teacher", "agent", "admin"].forEach((role) => {
            const option = document.createElement("option");
            option.value = role;
            option.textContent = role;
            if (user.role === role) option.selected = true;
            select.appendChild(option);
          });

          const saveBtn = document.createElement("button");
          saveBtn.className = "mini-button";
          saveBtn.textContent = "Save";
          saveBtn.addEventListener("click", async () => {
            await updateUserRole(user.id, select.value);
          });

          actions.appendChild(select);
          actions.appendChild(saveBtn);

          header.appendChild(info);
          header.appendChild(actions);

          item.appendChild(header);
          userList.appendChild(item);
        });
      } catch (error) {
        userList.innerHTML = "<p class=\"helper-text\">Unable to load users.</p>";
      }
    }

    const feedbackList = document.getElementById("admin-feedback-list");
    if (feedbackList) {
      try {
        const feedback = await fetchFeedbackInbox();
        feedbackList.innerHTML = "";
        if (!feedback.length) {
          feedbackList.innerHTML = "<p class=\"helper-text\">No feedback yet.</p>";
        } else {
          feedback.forEach((entry) => {
            const item = document.createElement("div");
            item.className = "feedback-item";
            const text = document.createElement("div");
            text.textContent = entry.message;
            const meta = document.createElement("div");
            meta.className = "template-meta";
            meta.textContent = `Rating: ${entry.rating || "N/A"} · ${formatDate(entry.createdAt)}`;
            item.appendChild(text);
            item.appendChild(meta);
            feedbackList.appendChild(item);
          });
        }
      } catch (error) {
        feedbackList.innerHTML = "<p class=\"helper-text\">Unable to load feedback.</p>";
      }
    }

    const analyticsList = document.getElementById("admin-analytics-summary");
    if (analyticsList) {
      try {
        const analytics = await apiRequest("/api/admin/analytics");
        analyticsList.innerHTML = "";

        const total = document.createElement("div");
        total.className = "template-item";
        total.textContent = `Total events tracked: ${analytics.total || 0}`;
        analyticsList.appendChild(total);

        if (analytics.daily && analytics.daily.length) {
          const chartWrapper = document.createElement("div");
          chartWrapper.className = "template-item";
          const chartTitle = document.createElement("strong");
          chartTitle.textContent = "Last 14 days activity";
          chartWrapper.appendChild(chartTitle);

          const chart = document.createElement("div");
          chart.className = "chart";
          const max = Math.max(...analytics.daily.map((entry) => entry.count), 1);
          analytics.daily.forEach((entry) => {
            const bar = document.createElement("div");
            bar.className = "chart-bar";
            bar.style.height = `${Math.round((entry.count / max) * 100)}%`;
            bar.textContent = entry.count;
            chart.appendChild(bar);
          });
          chartWrapper.appendChild(chart);

          const labels = document.createElement("div");
          labels.className = "template-meta";
          labels.textContent = analytics.daily
            .map((entry) => entry.date.slice(5))
            .join(" · ");
          chartWrapper.appendChild(labels);
          analyticsList.appendChild(chartWrapper);
        }

        const byName = document.createElement("div");
        byName.className = "template-item";
        const names = Object.entries(analytics.byName || {})
          .map(([name, count]) => `${name}: ${count}`)
          .join(" · ");
        byName.textContent = names || "No event breakdown available.";
        analyticsList.appendChild(byName);

        const topSubjects = document.createElement("div");
        topSubjects.className = "template-item";
        topSubjects.textContent =
          analytics.topSubjects && analytics.topSubjects.length
            ? `Top subjects: ${analytics.topSubjects
                .map((entry) => `${entry.name} (${entry.count})`)
                .join(" · ")}`
            : "Top subjects: N/A";
        analyticsList.appendChild(topSubjects);

        const templateMap = {};
        state.templates.forEach((template) => {
          templateMap[template.id] = buildTemplateTitle(template);
        });

        const topTemplates = document.createElement("div");
        topTemplates.className = "template-item";
        topTemplates.textContent =
          analytics.topTemplates && analytics.topTemplates.length
            ? `Top templates: ${analytics.topTemplates
                .map((entry) => `${templateMap[entry.id] || entry.id} (${entry.count})`)
                .join(" · ")}`
            : "Top templates: N/A";
        analyticsList.appendChild(topTemplates);
      } catch (error) {
        analyticsList.innerHTML = "<p class=\"helper-text\">Unable to load analytics.</p>";
      }
    }

    const auditList = document.getElementById("admin-audit-list");
    const exportJson = document.getElementById("audit-export-json");
    const exportCsv = document.getElementById("audit-export-csv");
    if (auditList) {
      try {
        const audit = await fetchAuditLog();
        auditList.innerHTML = "";
        if (!audit.length) {
          auditList.innerHTML = "<p class=\"helper-text\">No audit entries yet.</p>";
        } else {
          audit.forEach((entry) => {
            const item = document.createElement("div");
            item.className = "template-item";

            const title = document.createElement("strong");
            title.textContent = `${entry.actorName || "System"} · ${entry.action}`;

            const meta = document.createElement("div");
            meta.className = "template-meta";
            meta.textContent = `${entry.entity || "entity"} · ${formatDate(entry.timestamp)}`;

            const details = document.createElement("div");
            details.className = "template-meta";
            const metadata = entry.metadata ? JSON.stringify(entry.metadata) : "";
            details.textContent = metadata ? `Details: ${metadata}` : "Details: N/A";

            item.appendChild(title);
            item.appendChild(meta);
            item.appendChild(details);
            auditList.appendChild(item);
          });
        }
      } catch (error) {
        auditList.innerHTML = "<p class=\"helper-text\">Unable to load audit log.</p>";
      }
    }

    if (exportJson) {
      exportJson.addEventListener("click", async () => {
        try {
          await downloadAuditExport("json");
        } catch (error) {
          alert("Unable to export audit log.");
        }
      });
    }

    if (exportCsv) {
      exportCsv.addEventListener("click", async () => {
        try {
          await downloadAuditExport("csv");
        } catch (error) {
          alert("Unable to export audit log.");
        }
      });
    }
  }

  async function initAgent() {
    const accessNote = document.getElementById("agent-access-note");
    if (!accessNote) return;

    if (!getAuthToken()) {
      accessNote.textContent = "Sign in as an agent to access this studio.";
      return;
    }

    if (!isAgent()) {
      accessNote.textContent = "You do not have agent access.";
      return;
    }

    accessNote.textContent = "";

    await initTemplateManager({
      formId: "agent-template-form",
      listId: "agent-template-list",
      filterId: "agent-template-filter",
      searchId: "agent-template-search",
      clearId: "agent-template-clear",
      statusId: "agent-template-status",
      ownerOnly: true
    });

    await initLibraryManager({
      formId: "agent-library-form",
      listId: "agent-library-list",
      filterId: "agent-library-filter",
      searchId: "agent-library-search",
      clearId: "agent-library-clear",
      statusId: "agent-library-status",
      ownerOnly: true
    });
  }

  function buildLibraryCard(item) {
    const card = document.createElement("div");
    card.className = "template-item";

    const header = document.createElement("div");
    header.className = "template-header";

    const titleBlock = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = item.title;
    const meta = document.createElement("div");
    meta.className = "template-meta";
    const versionLabel = item.version ? `v${item.version}` : "v1";
    meta.textContent = `${item.subject || "N/A"} · ${item.grade || "All"} · ${item.type || "Resource"} · ${versionLabel}`;
    titleBlock.appendChild(title);
    titleBlock.appendChild(meta);

    header.appendChild(titleBlock);

    const summary = document.createElement("div");
    summary.className = "template-meta";
    summary.textContent = item.summary || "No summary provided.";

    const tags = document.createElement("div");
    tags.className = "template-meta";
    tags.textContent = item.tags?.length ? `Tags: ${item.tags.join(", ")}` : "Tags: N/A";

    const citations = document.createElement("div");
    citations.className = "template-meta";
    citations.textContent = item.citations?.length
      ? `Sources: ${item.citations.join("; ")}`
      : "Sources: N/A";

    const link = document.createElement("div");
    link.className = "template-meta";
    if (item.url) {
      const anchor = document.createElement("a");
      anchor.href = item.url;
      anchor.target = "_blank";
      anchor.rel = "noopener";
      anchor.textContent = "Open source";
      link.appendChild(anchor);
    } else {
      link.textContent = "Link: N/A";
    }

    card.appendChild(header);
    card.appendChild(summary);
    card.appendChild(tags);
    card.appendChild(citations);
    card.appendChild(link);
    return card;
  }

  function initLibrary() {
    const list = document.getElementById("library-list");
    if (!list) return;
    const search = document.getElementById("library-search");
    const filter = document.getElementById("library-filter");
    const empty = document.getElementById("library-empty");

    const render = () => {
      const query = search?.value?.toLowerCase() || "";
      const typeFilter = filter?.value || "all";
      const filtered = state.library.filter((item) => {
        if (item.status && item.status !== "published") return false;
        if (typeFilter !== "all" && item.type !== typeFilter) return false;
        if (!query) return true;
        const haystack = [
          item.title,
          item.summary,
          item.subject,
          item.grade,
          item.tags?.join(" ")
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      });

      list.innerHTML = "";
      if (!filtered.length) {
        if (empty) empty.style.display = "block";
        return;
      }
      if (empty) empty.style.display = "none";

      filtered.forEach((item) => {
        list.appendChild(buildLibraryCard(item));
      });
    };

    render();
    trackEvent("library_view", {});

    if (search) search.addEventListener("input", render);
    if (filter) filter.addEventListener("change", render);
  }

  function initLogin() {
    const form = document.getElementById("login-form");
    if (!form) return;

    const errorBox = document.getElementById("login-error");
    const statusText = document.getElementById("login-status");
    const nameInput = document.getElementById("login-name");
    const emailInput = document.getElementById("login-email");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!emailInput?.value?.trim()) {
        if (errorBox) {
          errorBox.textContent = "Please enter your email address.";
          errorBox.classList.add("is-visible");
        }
        return;
      }

      if (errorBox) errorBox.classList.remove("is-visible");

      try {
        const user = await loginUser({
          name: nameInput?.value?.trim(),
          email: emailInput.value.trim()
        });
        setStoredValue(storage.profileName, user.name || user.email);
        if (statusText) statusText.textContent = `Signed in as ${user.name || user.email}`;
        trackEvent("login", { email: user.email });
        await syncQueuedPlans();
        window.location.href = "index.html";
      } catch (error) {
        if (errorBox) {
          errorBox.textContent = error.message || "Login failed.";
          errorBox.classList.add("is-visible");
        }
      }
    });
  }

  function initSignup() {
    const form = document.getElementById("signup-form");
    if (!form) return;

    const errorBox = document.getElementById("signup-error");
    const statusText = document.getElementById("signup-status");
    const nameInput = document.getElementById("signup-name");
    const emailInput = document.getElementById("signup-email");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!emailInput?.value?.trim()) {
        if (errorBox) {
          errorBox.textContent = "Please enter your email address.";
          errorBox.classList.add("is-visible");
        }
        return;
      }

      if (errorBox) errorBox.classList.remove("is-visible");

      try {
        const user = await loginUser({
          name: nameInput?.value?.trim(),
          email: emailInput.value.trim()
        });
        setStoredValue(storage.profileName, user.name || user.email);
        if (statusText) statusText.textContent = `Account created for ${user.name || user.email}`;
        trackEvent("signup", { email: user.email });
        await syncQueuedPlans();
        window.location.href = "index.html";
      } catch (error) {
        if (errorBox) {
          errorBox.textContent = error.message || "Sign up failed.";
          errorBox.classList.add("is-visible");
        }
      }
    });
  }

  async function initLessonPlan() {
    const title = document.getElementById("lesson-title");
    const subtitle = document.getElementById("lesson-subtitle");
    if (!title || !subtitle) return;

    const strand = document.getElementById("lesson-strand");
    const subStrand = document.getElementById("lesson-substrand");

    const params = new URLSearchParams(window.location.search);
    const planId = params.get("planId");
    let plan = null;

    if (planId) {
      const localPlans = getLocalPlans();
      plan = localPlans.find((item) => item.id === planId) || null;
      if (!plan && getAuthToken() && isOnline()) {
        const plans = await fetchPlans();
        plan = plans.find((item) => item.id === planId) || null;
      }
    }

    if (!plan) {
      plan = parseJSON(getStoredValue(storage.lastLesson, ""), null);
    }

    if (!plan) {
      plan = buildPlanFromTemplate({
        grade: params.get("grade"),
        subject: params.get("subject"),
        topic: params.get("topic"),
        subtopic: params.get("subtopic"),
        templateId: null
      });
    }

    title.textContent = `${plan.grade} ${plan.subject}`;
    subtitle.textContent = `${plan.topic} - ${plan.subtopic}`;
    if (strand) strand.textContent = `Strand: ${plan.strand}`;
    if (subStrand) subStrand.textContent = `Sub-strand: ${plan.subStrand}`;

    renderList(document.getElementById("lesson-slos"), plan.learningOutcomes);
    renderList(document.getElementById("lesson-questions"), plan.keyInquiryQuestions);
    renderList(document.getElementById("lesson-resources"), plan.resources);
    renderList(document.getElementById("lesson-competencies"), plan.coreCompetencies);
    renderList(document.getElementById("lesson-values"), plan.values);
    renderList(document.getElementById("lesson-activities"), plan.learningActivities);
    renderList(document.getElementById("lesson-assessment"), plan.assessment);
    renderList(document.getElementById("lesson-extended"), plan.extendedActivity);

    const sources = state.library
      .filter((item) => {
        const subjectMatch = item.subject?.toLowerCase() === plan.subject?.toLowerCase();
        const gradeMatch = !item.grade || item.grade === plan.grade;
        return subjectMatch && gradeMatch && item.status !== "archived";
      })
      .slice(0, 3)
      .map((item) => (item.url ? `${item.title} - ${item.url}` : item.title));
    renderList(document.getElementById("lesson-sources"), sources);

    const printButton = document.querySelector(".print-button");
    if (printButton) {
      printButton.addEventListener("click", () => {
        trackEvent("plan_print", { subject: plan.subject });
        window.print();
      });
    }
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(() => {
        // Ignore registration errors for offline preview.
      });
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    await loadTemplates();
    await loadLibrary();
    state.user = parseJSON(getStoredValue(storage.authUser, ""), null);
    await fetchMe();

    trackEvent("page_view", { page: window.location.pathname });
    updateAuthCard();
    initHome();
    initProfile();
    initLessonPlan();
    initRecents();
    initLibrary();
    initSettings();
    initLogin();
    initSignup();
    initAdmin();
    initAgent();
    syncQueuedPlans();
    syncFeedbackQueue();
    flushAnalytics();
    registerServiceWorker();
  });

  window.addEventListener("online", () => {
    refreshSyncIndicators();
    updateAuthCard();
    syncQueuedPlans();
    syncFeedbackQueue();
    flushAnalytics();
  });

  window.addEventListener("offline", () => {
    refreshSyncIndicators();
    updateAuthCard();
  });
})();
