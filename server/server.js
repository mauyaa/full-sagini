const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3001;
const dbPath = path.join(__dirname, "data", "db.json");
const webappPath = path.join(__dirname, "..", "webapp");
const templatesSeedPath = path.join(__dirname, "..", "webapp", "data", "cbc-templates.json");
const librarySeedPath = path.join(__dirname, "..", "webapp", "data", "library.json");
const adminEmails = (process.env.SAGINI_ADMIN_EMAILS || "admin@sagini.com")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);
const agentEmails = (process.env.SAGINI_AGENT_EMAILS || "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

const generateId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : crypto.randomBytes(16).toString("hex");

app.use(cors());
app.use(express.json({ limit: "1mb" }));

function normalizeDb(db) {
  const normalized = {
    users: [],
    sessions: [],
    plans: [],
    analytics: [],
    feedback: [],
    templates: [],
    library: [],
    audit: []
  };
  return { ...normalized, ...db };
}

function hydrateTemplate(template) {
  return {
    ...template,
    status: template.status || "draft",
    version: template.version || 1,
    reviews: template.reviews || [],
    history: template.history || [],
    createdBy: template.createdBy || "seed",
    updatedBy: template.updatedBy || template.createdBy || "seed",
    updatedAt: template.updatedAt || template.createdAt || new Date().toISOString()
  };
}

function hydrateLibrary(item) {
  return {
    ...item,
    status: item.status || "draft",
    version: item.version || 1,
    reviews: item.reviews || [],
    history: item.history || [],
    createdBy: item.createdBy || "seed",
    updatedBy: item.updatedBy || item.createdBy || "seed",
    updatedAt: item.updatedAt || item.createdAt || new Date().toISOString()
  };
}

function ensureTemplates(db) {
  if (db.templates && db.templates.length > 0) return false;
  try {
    const raw = fs.readFileSync(templatesSeedPath, "utf-8");
    const seed = JSON.parse(raw);
    db.templates = (Array.isArray(seed) ? seed : []).map((template) =>
      hydrateTemplate({
        ...template,
        id: template.id || generateId(),
        status: template.status || "published",
        createdBy: template.createdBy || "seed",
        createdAt: template.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
    );
  } catch (error) {
    db.templates = db.templates || [];
  }
  return true;
}

function ensureLibrary(db) {
  if (db.library && db.library.length > 0) return false;
  try {
    const raw = fs.readFileSync(librarySeedPath, "utf-8");
    const seed = JSON.parse(raw);
    db.library = (Array.isArray(seed) ? seed : []).map((item) =>
      hydrateLibrary({
        ...item,
        id: item.id || generateId(),
        status: item.status || "published",
        createdBy: item.createdBy || "seed",
        createdAt: item.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
    );
  } catch (error) {
    db.library = db.library || [];
  }
  return true;
}

function loadDb() {
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const raw = fs.readFileSync(dbPath, "utf-8");
    const db = normalizeDb(JSON.parse(raw));
    db.templates = db.templates.map(hydrateTemplate);
    db.library = db.library.map(hydrateLibrary);
    const didSeedTemplates = ensureTemplates(db);
    const didSeedLibrary = ensureLibrary(db);
    if (didSeedTemplates || didSeedLibrary) saveDb(db);
    return db;
  } catch (error) {
    const db = normalizeDb({});
    ensureTemplates(db);
    ensureLibrary(db);
    saveDb(db);
    return db;
  }
}

function saveDb(data) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
}

function sanitize(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function normalizeList(value, maxLength = 200) {
  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item, maxLength)).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split("\n")
      .map((item) => sanitize(item, maxLength))
      .filter(Boolean);
  }
  return [];
}

function snapshotTemplate(template) {
  const { history, reviews, ...rest } = template;
  return { ...rest };
}

function snapshotLibrary(item) {
  const { history, reviews, ...rest } = item;
  return { ...rest };
}

function logAudit(db, entry) {
  db.audit = db.audit || [];
  db.audit.unshift({
    id: generateId(),
    actorId: entry.actorId || "system",
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId || null,
    metadata: entry.metadata || {},
    timestamp: new Date().toISOString()
  });
  db.audit = db.audit.slice(0, 500);
}

function isValidUrl(value) {
  if (!value) return false;
  return /^https?:\/\//i.test(value.trim());
}

function hasValidCitation(item) {
  if (isValidUrl(item.url)) return true;
  const citations = Array.isArray(item.citations) ? item.citations : [];
  return citations.some((citation) => isValidUrl(citation));
}

function csvEscape(value) {
  const text = String(value ?? "");
  if (text.includes("\"") || text.includes(",") || text.includes("\n")) {
    return `"${text.replace(/"/g, "\"\"")}"`;
  }
  return text;
}

function getRoleForEmail(email, db) {
  if (adminEmails.includes(email)) return "admin";
  if (agentEmails.includes(email)) return "agent";
  const admins = db.users.filter((user) => user.role === "admin");
  if (admins.length === 0 && adminEmails.length === 0) return "admin";
  return "teacher";
}

function getToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    return header.replace("Bearer ", "").trim();
  }
  return req.headers["x-auth-token"];
}

function requireAuth(req, res, next) {
  const token = getToken(req);
  if (!token) return res.status(401).json({ error: "Missing token" });

  const db = loadDb();
  const session = db.sessions.find((item) => item.token === token);
  if (!session) return res.status(401).json({ error: "Invalid token" });

  const user = db.users.find((item) => item.id === session.userId);
  if (!user) return res.status(401).json({ error: "User not found" });

  req.user = user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    return next();
  };
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/auth/login", (req, res) => {
  const name = sanitize(req.body?.name, 120);
  const email = sanitize(req.body?.email, 120).toLowerCase();

  if (!email) {
    return res.status(400).json({ error: "Email is required" });
  }

  const db = loadDb();
  let user = db.users.find((item) => item.email === email);
  if (!user) {
    user = {
      id: generateId(),
      name: name || "Teacher",
      email,
      role: getRoleForEmail(email, db),
      createdAt: new Date().toISOString()
    };
    db.users.push(user);
    logAudit(db, {
      actorId: user.id,
      action: "user_created",
      entity: "user",
      entityId: user.id,
      metadata: { email: user.email }
    });
  } else if (name) {
    user.name = name;
  } else if (!user.role) {
    user.role = getRoleForEmail(email, db);
  }

  const token = generateId();
  db.sessions.push({
    token,
    userId: user.id,
    createdAt: new Date().toISOString()
  });
  logAudit(db, {
    actorId: user.id,
    action: "user_login",
    entity: "session",
    entityId: token,
    metadata: { email: user.email }
  });
  saveDb(db);

  res.json({ token, user });
});

app.get("/api/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.get("/api/users", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const users = db.users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || "teacher",
    createdAt: user.createdAt
  }));
  res.json({ users });
});

app.put("/api/users/:id", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const user = db.users.find((item) => item.id === req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });

  const role = sanitize(req.body?.role, 30).toLowerCase();
  if (!["admin", "agent", "teacher"].includes(role)) {
    return res.status(400).json({ error: "Invalid role" });
  }

  user.role = role;
  user.updatedAt = new Date().toISOString();
  logAudit(db, {
    actorId: req.user.id,
    action: "user_role_update",
    entity: "user",
    entityId: user.id,
    metadata: { role }
  });
  saveDb(db);
  res.json({ user });
});

app.post("/api/plans", requireAuth, (req, res) => {
  const plan = req.body?.plan || req.body;
  if (!plan) return res.status(400).json({ error: "Plan payload missing" });

  const db = loadDb();
  const storedPlan = {
    ...plan,
    id: plan.id || generateId(),
    userId: req.user.id,
    createdAt: plan.createdAt || new Date().toISOString()
  };

  db.plans.unshift(storedPlan);
  logAudit(db, {
    actorId: req.user.id,
    action: "plan_create",
    entity: "plan",
    entityId: storedPlan.id,
    metadata: { subject: storedPlan.subject, grade: storedPlan.grade }
  });
  saveDb(db);
  res.json({ plan: storedPlan });
});

app.get("/api/plans", requireAuth, (req, res) => {
  const db = loadDb();
  const plans = db.plans.filter((plan) => plan.userId === req.user.id);
  res.json({ plans });
});

app.get("/api/templates", (req, res) => {
  const token = getToken(req);
  const db = loadDb();
  const session = token ? db.sessions.find((item) => item.token === token) : null;
  const user = session ? db.users.find((item) => item.id === session.userId) : null;
  const userMap = new Map(db.users.map((item) => [item.id, item]));

  let templates = db.templates;
  if (!user || user.role === "teacher") {
    templates = templates.filter((template) => template.status === "published");
  } else if (user.role === "agent") {
    templates = templates.filter(
      (template) => template.status === "published" || template.createdBy === user.id
    );
  }

  const withAuthor = templates.map((template) => ({
    ...template,
    authorName:
      userMap.get(template.createdBy)?.name || template.createdBy,
    updatedByName:
      userMap.get(template.updatedBy)?.name || template.updatedBy,
    reviews: (template.reviews || []).map((review) => ({
      ...review,
      reviewerName:
        userMap.get(review.reviewerId)?.name || review.reviewerId,
      replies: (review.replies || []).map((reply) => ({
        ...reply,
        authorName:
          userMap.get(reply.authorId)?.name || reply.authorId
      }))
    }))
  }));

  res.json({ templates: withAuthor });
});

app.post("/api/templates", requireAuth, requireRole("admin", "agent"), (req, res) => {
  const payload = req.body || {};
  const db = loadDb();
  const role = req.user.role;

  const template = {
    id: generateId(),
    grade: sanitize(payload.grade, 60),
    subject: sanitize(payload.subject, 120),
    strand: sanitize(payload.strand, 120) || "N/A",
    subStrand: sanitize(payload.subStrand, 120) || "N/A",
    topic: sanitize(payload.topic, 120),
    subtopic: sanitize(payload.subtopic, 120),
    learningOutcomes: normalizeList(payload.learningOutcomes),
    keyInquiryQuestions: normalizeList(payload.keyInquiryQuestions),
    coreCompetencies: normalizeList(payload.coreCompetencies),
    values: normalizeList(payload.values),
    resources: normalizeList(payload.resources),
    learningActivities: normalizeList(payload.learningActivities),
    assessment: normalizeList(payload.assessment),
    extendedActivity: normalizeList(payload.extendedActivity),
    status: sanitize(payload.status, 20) || "draft",
    createdBy: req.user.id,
    updatedBy: req.user.id,
    version: 1,
    reviews: [],
    history: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (!template.grade || !template.subject || !template.topic) {
    return res.status(400).json({ error: "Grade, subject, and topic are required" });
  }

  if (role === "agent" && ["published", "archived"].includes(template.status)) {
    template.status = "pending";
  }

  db.templates.unshift(template);
  logAudit(db, {
    actorId: req.user.id,
    action: "template_create",
    entity: "template",
    entityId: template.id,
    metadata: { subject: template.subject, topic: template.topic, status: template.status }
  });
  saveDb(db);
  res.json({ template });
});

app.put("/api/templates/:id", requireAuth, requireRole("admin", "agent"), (req, res) => {
  const db = loadDb();
  const template = db.templates.find((item) => item.id === req.params.id);
  if (!template) return res.status(404).json({ error: "Template not found" });

  if (req.user.role === "agent" && template.createdBy !== req.user.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const payload = req.body || {};
  const historyEntry = {
    id: generateId(),
    version: template.version || 1,
    updatedAt: template.updatedAt || template.createdAt,
    updatedBy: template.updatedBy || template.createdBy,
    snapshot: snapshotTemplate(template)
  };
  template.history = [historyEntry, ...(template.history || [])].slice(0, 10);
  template.grade = sanitize(payload.grade, 60) || template.grade;
  template.subject = sanitize(payload.subject, 120) || template.subject;
  template.strand = sanitize(payload.strand, 120) || template.strand;
  template.subStrand = sanitize(payload.subStrand, 120) || template.subStrand;
  template.topic = sanitize(payload.topic, 120) || template.topic;
  template.subtopic = sanitize(payload.subtopic, 120) || template.subtopic;
  if (payload.learningOutcomes !== undefined) {
    template.learningOutcomes = normalizeList(payload.learningOutcomes);
  }
  if (payload.keyInquiryQuestions !== undefined) {
    template.keyInquiryQuestions = normalizeList(payload.keyInquiryQuestions);
  }
  if (payload.coreCompetencies !== undefined) {
    template.coreCompetencies = normalizeList(payload.coreCompetencies);
  }
  if (payload.values !== undefined) {
    template.values = normalizeList(payload.values);
  }
  if (payload.resources !== undefined) {
    template.resources = normalizeList(payload.resources);
  }
  if (payload.learningActivities !== undefined) {
    template.learningActivities = normalizeList(payload.learningActivities);
  }
  if (payload.assessment !== undefined) {
    template.assessment = normalizeList(payload.assessment);
  }
  if (payload.extendedActivity !== undefined) {
    template.extendedActivity = normalizeList(payload.extendedActivity);
  }
  const desiredStatus = sanitize(payload.status, 20) || template.status;
  if (req.user.role === "agent" && ["published", "archived"].includes(desiredStatus)) {
    template.status = "pending";
  } else {
    template.status = desiredStatus;
  }

  template.version = (template.version || 1) + 1;
  template.updatedBy = req.user.id;
  template.updatedAt = new Date().toISOString();

  logAudit(db, {
    actorId: req.user.id,
    action: "template_update",
    entity: "template",
    entityId: template.id,
    metadata: { status: template.status, version: template.version }
  });
  saveDb(db);
  res.json({ template });
});

app.delete("/api/templates/:id", requireAuth, requireRole("admin", "agent"), (req, res) => {
  const db = loadDb();
  const templateIndex = db.templates.findIndex((item) => item.id === req.params.id);
  if (templateIndex === -1) return res.status(404).json({ error: "Template not found" });

  const template = db.templates[templateIndex];
  if (req.user.role === "agent" && template.createdBy !== req.user.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

  db.templates.splice(templateIndex, 1);
  logAudit(db, {
    actorId: req.user.id,
    action: "template_delete",
    entity: "template",
    entityId: template.id,
    metadata: { subject: template.subject, topic: template.topic }
  });
  saveDb(db);
  res.json({ status: "deleted" });
});

app.post("/api/templates/:id/reviews", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const template = db.templates.find((item) => item.id === req.params.id);
  if (!template) return res.status(404).json({ error: "Template not found" });

  const comment = sanitize(req.body?.comment, 600);
  const status = sanitize(req.body?.status, 20);
  if (!comment && !status) {
    return res.status(400).json({ error: "Comment or status required" });
  }

  const historyEntry = {
    id: generateId(),
    version: template.version || 1,
    updatedAt: template.updatedAt || template.createdAt,
    updatedBy: template.updatedBy || template.createdBy,
    snapshot: snapshotTemplate(template)
  };
  template.history = [historyEntry, ...(template.history || [])].slice(0, 10);

  if (comment) {
    template.reviews = template.reviews || [];
    template.reviews.unshift({
      id: generateId(),
      reviewerId: req.user.id,
      comment,
      status: status || template.status,
      replies: [],
      createdAt: new Date().toISOString()
    });
  }

  if (status) {
    template.status = status;
  }

  template.version = (template.version || 1) + 1;
  template.updatedBy = req.user.id;
  template.updatedAt = new Date().toISOString();
  logAudit(db, {
    actorId: req.user.id,
    action: "template_review",
    entity: "template",
    entityId: template.id,
    metadata: { status: template.status }
  });
  saveDb(db);

  res.json({ template });
});

app.post(
  "/api/templates/:id/reviews/:reviewId/replies",
  requireAuth,
  requireRole("admin", "agent"),
  (req, res) => {
    const db = loadDb();
    const template = db.templates.find((item) => item.id === req.params.id);
    if (!template) return res.status(404).json({ error: "Template not found" });

    if (req.user.role === "agent" && template.createdBy !== req.user.id) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const review = (template.reviews || []).find((entry) => entry.id === req.params.reviewId);
    if (!review) return res.status(404).json({ error: "Review not found" });

    const message = sanitize(req.body?.message, 600);
    if (!message) {
      return res.status(400).json({ error: "Message required" });
    }

    review.replies = review.replies || [];
    review.replies.push({
      id: generateId(),
      authorId: req.user.id,
      message,
      createdAt: new Date().toISOString()
    });

    template.updatedBy = req.user.id;
    template.updatedAt = new Date().toISOString();
    logAudit(db, {
      actorId: req.user.id,
      action: "template_reply",
      entity: "template",
      entityId: template.id,
      metadata: { reviewId: review.id }
    });
    saveDb(db);

    res.json({ template });
  }
);

app.post("/api/templates/:id/rollback", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const template = db.templates.find((item) => item.id === req.params.id);
  if (!template) return res.status(404).json({ error: "Template not found" });

  const historyId = sanitize(req.body?.historyId, 120);
  const version = Number(req.body?.version || 0);
  const historyEntry = (template.history || []).find((entry) =>
    historyId ? entry.id === historyId : entry.version === version
  );
  if (!historyEntry) {
    return res.status(404).json({ error: "History entry not found" });
  }

  const currentSnapshot = snapshotTemplate(template);
  template.history = [
    {
      id: generateId(),
      version: template.version || 1,
      updatedAt: template.updatedAt || template.createdAt,
      updatedBy: template.updatedBy || template.createdBy,
      snapshot: currentSnapshot
    },
    ...(template.history || [])
  ].slice(0, 10);

  const snapshot = historyEntry.snapshot || {};
  Object.assign(template, hydrateTemplate(snapshot), {
    history: template.history,
    reviews: template.reviews || []
  });

  template.version = (template.version || 1) + 1;
  template.updatedBy = req.user.id;
  template.updatedAt = new Date().toISOString();
  logAudit(db, {
    actorId: req.user.id,
    action: "template_rollback",
    entity: "template",
    entityId: template.id,
    metadata: { version: template.version }
  });
  saveDb(db);

  res.json({ template });
});

app.get("/api/library", (req, res) => {
  const token = getToken(req);
  const db = loadDb();
  const session = token ? db.sessions.find((item) => item.token === token) : null;
  const user = session ? db.users.find((item) => item.id === session.userId) : null;
  const userMap = new Map(db.users.map((item) => [item.id, item]));

  let items = db.library;
  if (!user || user.role === "teacher") {
    items = items.filter((item) => item.status === "published");
  } else if (user.role === "agent") {
    items = items.filter((item) => item.status === "published" || item.createdBy === user.id);
  }

  const withAuthor = items.map((item) => ({
    ...item,
    authorName:
      userMap.get(item.createdBy)?.name || item.createdBy,
    updatedByName:
      userMap.get(item.updatedBy)?.name || item.updatedBy,
    reviews: (item.reviews || []).map((review) => ({
      ...review,
      reviewerName:
        userMap.get(review.reviewerId)?.name || review.reviewerId,
      replies: (review.replies || []).map((reply) => ({
        ...reply,
        authorName:
          userMap.get(reply.authorId)?.name || reply.authorId
      }))
    }))
  }));

  res.json({ library: withAuthor });
});

app.post("/api/library", requireAuth, requireRole("admin", "agent"), (req, res) => {
  const payload = req.body || {};
  const db = loadDb();
  const role = req.user.role;

  const item = {
    id: generateId(),
    title: sanitize(payload.title, 160),
    summary: sanitize(payload.summary, 1000),
    subject: sanitize(payload.subject, 120),
    grade: sanitize(payload.grade, 60),
    type: sanitize(payload.type, 60) || "Teaching guide",
    url: sanitize(payload.url, 300),
    tags: normalizeList(payload.tags, 60),
    citations: normalizeList(payload.citations, 300),
    status: sanitize(payload.status, 20) || "draft",
    createdBy: req.user.id,
    updatedBy: req.user.id,
    version: 1,
    reviews: [],
    history: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (!item.title || !item.subject) {
    return res.status(400).json({ error: "Title and subject are required" });
  }

  if (role === "agent" && ["published", "archived"].includes(item.status)) {
    item.status = "pending";
  }

  if (item.status === "published") {
    if (!item.summary) {
      return res.status(400).json({ error: "Summary is required to publish" });
    }
    if (!hasValidCitation(item)) {
      return res.status(400).json({ error: "At least one valid citation URL is required" });
    }
  }

  db.library.unshift(item);
  logAudit(db, {
    actorId: req.user.id,
    action: "library_create",
    entity: "library",
    entityId: item.id,
    metadata: { title: item.title, status: item.status }
  });
  saveDb(db);
  res.json({ item });
});

app.put("/api/library/:id", requireAuth, requireRole("admin", "agent"), (req, res) => {
  const db = loadDb();
  const item = db.library.find((entry) => entry.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Item not found" });
  if (req.user.role === "agent" && item.createdBy !== req.user.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const payload = req.body || {};
  const historyEntry = {
    id: generateId(),
    version: item.version || 1,
    updatedAt: item.updatedAt || item.createdAt,
    updatedBy: item.updatedBy || item.createdBy,
    snapshot: snapshotLibrary(item)
  };
  item.history = [historyEntry, ...(item.history || [])].slice(0, 10);
  item.title = sanitize(payload.title, 160) || item.title;
  item.summary = sanitize(payload.summary, 1000) || item.summary;
  item.subject = sanitize(payload.subject, 120) || item.subject;
  item.grade = sanitize(payload.grade, 60) || item.grade;
  item.type = sanitize(payload.type, 60) || item.type;
  item.url = sanitize(payload.url, 300) || item.url;
  if (payload.tags !== undefined) item.tags = normalizeList(payload.tags, 60);
  if (payload.citations !== undefined) item.citations = normalizeList(payload.citations, 300);

  const desiredStatus = sanitize(payload.status, 20) || item.status;
  if (req.user.role === "agent" && ["published", "archived"].includes(desiredStatus)) {
    item.status = "pending";
  } else {
    item.status = desiredStatus;
  }

  if (item.status === "published") {
    if (!item.summary) {
      return res.status(400).json({ error: "Summary is required to publish" });
    }
    if (!hasValidCitation(item)) {
      return res.status(400).json({ error: "At least one valid citation URL is required" });
    }
  }

  item.version = (item.version || 1) + 1;
  item.updatedBy = req.user.id;
  item.updatedAt = new Date().toISOString();
  logAudit(db, {
    actorId: req.user.id,
    action: "library_update",
    entity: "library",
    entityId: item.id,
    metadata: { status: item.status, version: item.version }
  });
  saveDb(db);
  res.json({ item });
});

app.delete("/api/library/:id", requireAuth, requireRole("admin", "agent"), (req, res) => {
  const db = loadDb();
  const index = db.library.findIndex((entry) => entry.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: "Item not found" });

  const item = db.library[index];
  if (req.user.role === "agent" && item.createdBy !== req.user.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

  db.library.splice(index, 1);
  logAudit(db, {
    actorId: req.user.id,
    action: "library_delete",
    entity: "library",
    entityId: item.id,
    metadata: { title: item.title }
  });
  saveDb(db);
  res.json({ status: "deleted" });
});

app.post("/api/library/:id/reviews", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const item = db.library.find((entry) => entry.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Item not found" });

  const comment = sanitize(req.body?.comment, 600);
  const status = sanitize(req.body?.status, 20);
  if (!comment && !status) {
    return res.status(400).json({ error: "Comment or status required" });
  }

  const historyEntry = {
    id: generateId(),
    version: item.version || 1,
    updatedAt: item.updatedAt || item.createdAt,
    updatedBy: item.updatedBy || item.createdBy,
    snapshot: snapshotLibrary(item)
  };
  item.history = [historyEntry, ...(item.history || [])].slice(0, 10);

  if (comment) {
    item.reviews = item.reviews || [];
    item.reviews.unshift({
      id: generateId(),
      reviewerId: req.user.id,
      comment,
      status: status || item.status,
      replies: [],
      createdAt: new Date().toISOString()
    });
  }

  if (status) {
    item.status = status;
  }

  item.version = (item.version || 1) + 1;
  item.updatedBy = req.user.id;
  item.updatedAt = new Date().toISOString();
  logAudit(db, {
    actorId: req.user.id,
    action: "library_review",
    entity: "library",
    entityId: item.id,
    metadata: { status: item.status }
  });
  saveDb(db);
  res.json({ item });
});

app.post(
  "/api/library/:id/reviews/:reviewId/replies",
  requireAuth,
  requireRole("admin", "agent"),
  (req, res) => {
    const db = loadDb();
    const item = db.library.find((entry) => entry.id === req.params.id);
    if (!item) return res.status(404).json({ error: "Item not found" });

    if (req.user.role === "agent" && item.createdBy !== req.user.id) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const review = (item.reviews || []).find((entry) => entry.id === req.params.reviewId);
    if (!review) return res.status(404).json({ error: "Review not found" });

    const message = sanitize(req.body?.message, 600);
    if (!message) {
      return res.status(400).json({ error: "Message required" });
    }

    review.replies = review.replies || [];
    review.replies.push({
      id: generateId(),
      authorId: req.user.id,
      message,
      createdAt: new Date().toISOString()
    });

    item.updatedBy = req.user.id;
    item.updatedAt = new Date().toISOString();
    logAudit(db, {
      actorId: req.user.id,
      action: "library_reply",
      entity: "library",
      entityId: item.id,
      metadata: { reviewId: review.id }
    });
    saveDb(db);

    res.json({ item });
  }
);

app.post("/api/library/:id/rollback", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const item = db.library.find((entry) => entry.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Item not found" });

  const historyId = sanitize(req.body?.historyId, 120);
  const version = Number(req.body?.version || 0);
  const historyEntry = (item.history || []).find((entry) =>
    historyId ? entry.id === historyId : entry.version === version
  );
  if (!historyEntry) {
    return res.status(404).json({ error: "History entry not found" });
  }

  const currentSnapshot = snapshotLibrary(item);
  item.history = [
    {
      id: generateId(),
      version: item.version || 1,
      updatedAt: item.updatedAt || item.createdAt,
      updatedBy: item.updatedBy || item.createdBy,
      snapshot: currentSnapshot
    },
    ...(item.history || [])
  ].slice(0, 10);

  const snapshot = historyEntry.snapshot || {};
  Object.assign(item, hydrateLibrary(snapshot), {
    history: item.history,
    reviews: item.reviews || []
  });

  item.version = (item.version || 1) + 1;
  item.updatedBy = req.user.id;
  item.updatedAt = new Date().toISOString();
  logAudit(db, {
    actorId: req.user.id,
    action: "library_rollback",
    entity: "library",
    entityId: item.id,
    metadata: { version: item.version }
  });
  saveDb(db);
  res.json({ item });
});

app.post("/api/feedback", (req, res) => {
  const token = getToken(req);
  const db = loadDb();
  const session = db.sessions.find((item) => item.token === token);
  const userId = session ? session.userId : null;

  const message = sanitize(req.body?.message, 1000);
  const rating = Number(req.body?.rating || 0);

  if (!message) {
    return res.status(400).json({ error: "Message is required" });
  }

  db.feedback.unshift({
    id: generateId(),
    userId,
    message,
    rating: Number.isNaN(rating) ? 0 : rating,
    createdAt: new Date().toISOString()
  });
  logAudit(db, {
    actorId: userId,
    action: "feedback_submit",
    entity: "feedback",
    entityId: db.feedback[0].id,
    metadata: { rating }
  });
  saveDb(db);
  res.json({ status: "ok" });
});

app.get("/api/feedback", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  res.json({ feedback: db.feedback });
});

app.post("/api/analytics", (req, res) => {
  const token = getToken(req);
  const db = loadDb();
  const session = db.sessions.find((item) => item.token === token);
  const userId = session ? session.userId : null;

  const events = Array.isArray(req.body?.events) ? req.body.events : [];
  const storedEvents = events.map((event) => ({
    id: generateId(),
    userId,
    name: sanitize(event?.name, 120),
    data: event?.data || {},
    timestamp: event?.timestamp || new Date().toISOString()
  }));

  db.analytics.push(...storedEvents);
  saveDb(db);
  res.json({ stored: storedEvents.length });
});

app.get("/api/admin/summary", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  res.json({
    users: db.users.length,
    templates: db.templates.length,
    library: db.library.length,
    plans: db.plans.length,
    feedback: db.feedback.length
  });
});

app.get("/api/admin/audit", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const limit = Math.min(Number(req.query.limit || 50), 200);
  const userMap = new Map(db.users.map((item) => [item.id, item]));
  const audit = (db.audit || []).slice(0, limit).map((entry) => ({
    ...entry,
    actorName: userMap.get(entry.actorId)?.name || entry.actorId
  }));
  res.json({ audit });
});

app.get("/api/admin/audit/export", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const format = sanitize(req.query.format || "json", 10).toLowerCase();
  const userMap = new Map(db.users.map((item) => [item.id, item]));
  const audit = (db.audit || []).map((entry) => ({
    ...entry,
    actorName: userMap.get(entry.actorId)?.name || entry.actorId
  }));

  if (format === "csv") {
    const header = ["id", "actorName", "action", "entity", "entityId", "timestamp", "metadata"];
    const lines = [header.join(",")];
    audit.forEach((entry) => {
      lines.push(
        [
          csvEscape(entry.id),
          csvEscape(entry.actorName),
          csvEscape(entry.action),
          csvEscape(entry.entity),
          csvEscape(entry.entityId || ""),
          csvEscape(entry.timestamp),
          csvEscape(JSON.stringify(entry.metadata || {}))
        ].join(",")
      );
    });
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=\"sagini-audit.csv\"");
    res.send(lines.join("\n"));
    return;
  }

  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", "attachment; filename=\"sagini-audit.json\"");
  res.json({ audit });
});

app.get("/api/admin/analytics", requireAuth, requireRole("admin"), (req, res) => {
  const db = loadDb();
  const byName = {};
  const byDay = {};
  const subjects = {};
  const templates = {};

  db.analytics.forEach((event) => {
    const name = event.name || "unknown";
    byName[name] = (byName[name] || 0) + 1;
    const dayKey = (event.timestamp || "").slice(0, 10);
    if (dayKey) {
      byDay[dayKey] = (byDay[dayKey] || 0) + 1;
    }

    if (event.data?.subject) {
      const subject = sanitize(String(event.data.subject), 120);
      subjects[subject] = (subjects[subject] || 0) + 1;
    }
    if (event.data?.templateId) {
      const templateId = sanitize(String(event.data.templateId), 120);
      templates[templateId] = (templates[templateId] || 0) + 1;
    }
  });

  const daily = Object.entries(byDay)
    .sort(([a], [b]) => (a > b ? 1 : -1))
    .slice(-14)
    .map(([date, count]) => ({ date, count }));

  res.json({
    total: db.analytics.length,
    byName,
    daily,
    topSubjects: Object.entries(subjects)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([name, count]) => ({ name, count })),
    topTemplates: Object.entries(templates)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([id, count]) => ({ id, count }))
  });
});

app.use("/", express.static(webappPath));

app.listen(PORT, () => {
  console.log(`Sagini server running on port ${PORT}`);
});
