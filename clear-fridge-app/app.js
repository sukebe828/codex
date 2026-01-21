const STORAGE_KEYS = {
  pantry: "clearfridge.pantry",
  sessions: "clearfridge.sessions",
  feedback: "clearfridge.feedback",
};

const STAPLES = ["雞蛋", "白飯", "洋蔥", "蒜", "醬油"];

const state = {
  pantry: [],
  sessions: [],
  feedback: {},
  activeSessionId: null,
};

const elements = {
  navButtons: document.querySelectorAll(".nav-button"),
  views: document.querySelectorAll(".view"),
  expiringChips: document.getElementById("expiring-chips"),
  pantryForm: document.getElementById("pantry-form"),
  pantryList: document.getElementById("pantry-list"),
  savePantry: document.getElementById("save-pantry"),
  resetPantry: document.getElementById("reset-pantry"),
  constraintsForm: document.getElementById("constraints-form"),
  clearFridgeButton: document.getElementById("clear-fridge-button"),
  rerollButton: document.getElementById("reroll-button"),
  recommendationStatus: document.getElementById("recommendation-status"),
  results: document.getElementById("results"),
  historyList: document.getElementById("history-list"),
  recipeDetail: document.getElementById("recipe-detail"),
  backToResults: document.getElementById("back-to-results"),
};

function loadStorage() {
  state.pantry = JSON.parse(localStorage.getItem(STORAGE_KEYS.pantry) || "[]");
  state.sessions = JSON.parse(localStorage.getItem(STORAGE_KEYS.sessions) || "[]");
  state.feedback = JSON.parse(localStorage.getItem(STORAGE_KEYS.feedback) || "{}");
}

function saveStorage() {
  localStorage.setItem(STORAGE_KEYS.pantry, JSON.stringify(state.pantry));
  localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(state.sessions));
  localStorage.setItem(STORAGE_KEYS.feedback, JSON.stringify(state.feedback));
}

function setView(viewName) {
  elements.views.forEach((view) => {
    view.classList.toggle("is-active", view.id === `view-${viewName}`);
  });
  elements.navButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === viewName);
  });
  if (viewName === "home") {
    renderResults();
  }
}

function uuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function todayISO() {
  return new Date().toISOString().split("T")[0];
}

function daysBetween(dateStr) {
  if (!dateStr) return null;
  const date = new Date(dateStr);
  const now = new Date();
  const diff = date.setHours(0, 0, 0, 0) - now.setHours(0, 0, 0, 0);
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function computeUrgency(item) {
  const daysToExpiry = daysBetween(item.expires_on);
  let urgency = 1;
  if (daysToExpiry !== null) {
    if (daysToExpiry <= 3) urgency = 3;
    else if (daysToExpiry <= 7) urgency = 2;
  }
  urgency += Number(item.priority_override || 0);
  return Math.min(3, Math.max(1, urgency));
}

function expiringSnapshot() {
  return state.pantry
    .filter((item) => !item.is_archived && !item.avoid_recommend)
    .map((item) => ({
      name: item.name,
      expires_on: item.expires_on || null,
      urgency: computeUrgency(item),
      days_to_expiry: daysBetween(item.expires_on),
    }))
    .sort((a, b) => {
      if (b.urgency !== a.urgency) return b.urgency - a.urgency;
      if (a.days_to_expiry === null) return 1;
      if (b.days_to_expiry === null) return -1;
      return a.days_to_expiry - b.days_to_expiry;
    });
}

function pantrySnapshot(expiring) {
  const expiringTop = expiring.slice(0, 8).map((item) => item.name);
  const staples = STAPLES.filter((name) =>
    state.pantry.some((item) =>
      item.name.includes(name) && !item.is_archived && !item.avoid_recommend
    )
  ).slice(0, 3);
  const combined = [...new Set([...expiringTop, ...staples])];
  return combined.map((name) => ({ name }));
}

function renderExpiringChips() {
  elements.expiringChips.innerHTML = "";
  const expiring = expiringSnapshot();
  if (expiring.length === 0) {
    elements.expiringChips.innerHTML = "<span class=\"subtle\">暫時無快到期食材。</span>";
    return;
  }
  expiring.slice(0, 12).forEach((item) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    if (item.days_to_expiry !== null) {
      if (item.days_to_expiry <= 3) chip.classList.add("urgent");
      else if (item.days_to_expiry <= 7) chip.classList.add("soon");
    }
    const expiryLabel = item.expires_on ? `・${item.expires_on}` : "・無日期";
    chip.textContent = `${item.name}${expiryLabel}`;
    elements.expiringChips.appendChild(chip);
  });
}

function renderPantryList() {
  elements.pantryList.innerHTML = "";
  const active = state.pantry.filter((item) => !item.is_archived);
  if (active.length === 0) {
    elements.pantryList.innerHTML = "<span class=\"subtle\">未有食材，先新增吧。</span>";
    return;
  }
  active.forEach((item) => {
    const wrapper = document.createElement("div");
    wrapper.className = "list-item";

    const info = document.createElement("div");
    const qty = item.qty ? `${item.qty}${item.unit || ""}` : "";
    info.innerHTML = `
      <h4>${item.name}</h4>
      <p>${[qty, item.category, item.expires_on].filter(Boolean).join("・")}</p>
      <p>優先度：${computeUrgency(item)} ・ ${item.avoid_recommend ? "不推薦" : "可推薦"}</p>
    `;

    const actions = document.createElement("div");
    actions.className = "list-actions";
    const editBtn = document.createElement("button");
    editBtn.textContent = "編輯";
    editBtn.className = "ghost";
    editBtn.addEventListener("click", () => fillPantryForm(item));

    const archiveBtn = document.createElement("button");
    archiveBtn.textContent = "用完";
    archiveBtn.className = "ghost";
    archiveBtn.addEventListener("click", () => {
      item.is_archived = true;
      item.updated_at = new Date().toISOString();
      saveStorage();
      render();
    });

    const delayBtn = document.createElement("button");
    delayBtn.textContent = "延後";
    delayBtn.className = "ghost";
    delayBtn.addEventListener("click", () => {
      item.priority_override = -1;
      item.updated_at = new Date().toISOString();
      saveStorage();
      render();
    });

    const avoidBtn = document.createElement("button");
    avoidBtn.textContent = item.avoid_recommend ? "取消避開" : "唔好推";
    avoidBtn.className = "ghost";
    avoidBtn.addEventListener("click", () => {
      item.avoid_recommend = !item.avoid_recommend;
      item.updated_at = new Date().toISOString();
      saveStorage();
      render();
    });

    actions.append(editBtn, archiveBtn, delayBtn, avoidBtn);
    wrapper.append(info, actions);
    elements.pantryList.appendChild(wrapper);
  });
}

function fillPantryForm(item) {
  elements.pantryForm.id.value = item.id;
  elements.pantryForm.name.value = item.name;
  elements.pantryForm.qty.value = item.qty || "";
  elements.pantryForm.unit.value = item.unit || "";
  elements.pantryForm.category.value = item.category || "";
  elements.pantryForm.expires_on.value = item.expires_on || "";
  elements.pantryForm.priority_override.value = String(item.priority_override || 0);
  elements.pantryForm.avoid_recommend.checked = Boolean(item.avoid_recommend);
  setView("pantry");
}

function resetPantryForm() {
  elements.pantryForm.reset();
  elements.pantryForm.id.value = "";
  elements.pantryForm.priority_override.value = "0";
}

function savePantryItem() {
  const form = elements.pantryForm;
  const item = {
    id: form.id.value || uuid(),
    name: form.name.value.trim(),
    qty: form.qty.value.trim(),
    unit: form.unit.value.trim(),
    category: form.category.value,
    expires_on: form.expires_on.value || null,
    priority_override: Number(form.priority_override.value || 0),
    avoid_recommend: form.avoid_recommend.checked,
    is_archived: false,
    updated_at: new Date().toISOString(),
  };

  if (!item.name) return;

  const existingIndex = state.pantry.findIndex((entry) => entry.id === item.id);
  if (existingIndex >= 0) {
    state.pantry[existingIndex] = { ...state.pantry[existingIndex], ...item };
  } else {
    item.created_at = new Date().toISOString();
    state.pantry.unshift(item);
  }

  saveStorage();
  resetPantryForm();
  render();
}

function readConstraints() {
  const formData = new FormData(elements.constraintsForm);
  return {
    servings: Number(formData.get("servings") || 2),
    time_limit_min: Number(formData.get("time_limit_min") || 30),
    one_pan_preference: Boolean(formData.get("one_pan_preference")),
    dietary: {
      vegetarian: Boolean(formData.get("dietary_vegetarian")),
      no_pork: Boolean(formData.get("dietary_no_pork")),
      no_dairy: Boolean(formData.get("dietary_no_dairy")),
    },
    avoid_ingredients: String(formData.get("avoid_ingredients") || "")
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter(Boolean),
  };
}

function buildMockRecipe(index, expiring, pantry, constraints) {
  const rescue = expiring[index % expiring.length] || expiring[0];
  const rescueName = rescue ? rescue.name : pantry[0]?.name || "時令蔬菜";
  const baseTime = Math.min(constraints.time_limit_min + 5, 30 + index * 5);
  const missingOptional = [{ name: "高湯", amount: "適量" }];
  const ingredientsUse = [
    { name: rescueName, amount: "1 份" },
    { name: "蒜", amount: "1-2 瓣" },
    { name: "醬油", amount: "少量" },
  ];
  const steps = [
    { min: 3, text: `處理 ${rescueName}，切好備用。` },
    { min: 5, text: "熱鍋落油，炒香蒜。" },
    { min: 6, text: `加入 ${rescueName} 快炒調味。` },
    { min: 4, text: "加少量高湯或清水收汁即可。" },
  ];
  return {
    recipe_id: `r${index + 1}`,
    title: `${rescueName}快炒一鍋出`,
    time_min: baseTime,
    difficulty: 1 + (index % 3),
    why_this: ["清到快到期食材", "一鍋搞掂", "步驟少"],
    rescues: [rescueName],
    pantry_coverage_score: Math.min(0.95, 0.65 + index * 0.1),
    ingredients_use: ingredientsUse,
    missing_optional: missingOptional,
    substitutes: [
      {
        if_missing: "高湯",
        use_instead: "清水 + 少少鹽/醬油",
      },
    ],
    tools: constraints.one_pan_preference ? ["一個鍋", "鍋鏟"] : ["平底鑊", "鍋鏟"],
    steps,
    food_safety_note: `${rescueName} 要煮透，保持食材熟透。`,
  };
}

function mockLLMResponse(expiring, constraints, pantryUsed) {
  const recipes = [0, 1, 2].map((idx) =>
    buildMockRecipe(idx, expiring, pantryUsed, constraints)
  );
  return {
    version: "cooktonight.v1",
    locale: "zh-Hant",
    mode: "clearfridge",
    expiring_soon: expiring.map(({ name, expires_on, urgency }) => ({
      name,
      expires_on,
      urgency,
    })),
    constraints_used: constraints,
    pantry_used_for_reasoning: pantryUsed,
    recipes,
    shopping_list: [{ name: "高湯", optional: true }],
    fallbacks: ["冇高湯：清水 + 少少鹽/醬油一樣得"],
  };
}

function createSession() {
  const expiring = expiringSnapshot();
  const constraints = readConstraints();
  const expiringFiltered = expiring.filter(
    (item) => !constraints.avoid_ingredients.includes(item.name)
  );
  let expiringUsed = expiringFiltered.length > 0 ? expiringFiltered : expiring;
  if (expiringUsed.length === 0) {
    expiringUsed = [{ name: "時令蔬菜", expires_on: null, urgency: 1 }];
  }
  const pantryUsed = pantrySnapshot(expiringUsed);

  const payload = {
    locale: "zh-Hant",
    mode: "clearfridge",
    today: todayISO(),
    constraints,
    expiring_soon: expiringUsed,
    pantry_for_reasoning: pantryUsed.map((item) => item.name),
  };

  const llmResult = mockLLMResponse(expiringUsed, constraints, pantryUsed);
  const responseText = JSON.stringify(llmResult);
  let parsed;
  try {
    parsed = JSON.parse(responseText);
  } catch (error) {
    elements.recommendationStatus.textContent = "JSON 解析失敗，請再試一次。";
    return null;
  }

  if (!parsed.recipes || parsed.recipes.length !== 3) {
    elements.recommendationStatus.textContent = "食譜數量不足，請重試。";
    return null;
  }

  const session = {
    id: uuid(),
    mode: "clearfridge",
    constraints: payload.constraints,
    pantry_snapshot: pantryUsed,
    expiring_snapshot: expiringUsed,
    ai_result: parsed,
    created_at: new Date().toISOString(),
  };

  state.sessions.unshift(session);
  state.activeSessionId = session.id;
  saveStorage();
  return session;
}

function renderResults() {
  elements.results.innerHTML = "";
  const session = state.sessions.find((item) => item.id === state.activeSessionId);
  if (!session) {
    elements.results.innerHTML = "<p class=\"subtle\">未有結果，按「幫我清雪櫃」開始。</p>";
    return;
  }

  session.ai_result.recipes.forEach((recipe) => {
    const card = document.createElement("div");
    card.className = "recipe-card";
    card.innerHTML = `
      <h3>${recipe.title}</h3>
      <div class="badge-row">
        <span class="badge">${recipe.time_min} 分鐘</span>
        <span class="badge">難度 ${recipe.difficulty}/5</span>
        <span class="badge">覆蓋率 ${Math.round(recipe.pantry_coverage_score * 100)}%</span>
        <span class="badge">缺少 ${recipe.missing_optional.length} 項</span>
      </div>
      <div class="rescues">救到：${recipe.rescues.join("、")}</div>
    `;

    const actions = document.createElement("div");
    actions.className = "actions";
    const detailButton = document.createElement("button");
    detailButton.textContent = "睇詳情";
    detailButton.className = "ghost";
    detailButton.addEventListener("click", () => openRecipe(session, recipe.recipe_id));

    const feedback = renderFeedback(session.id, recipe.recipe_id);

    actions.append(detailButton, feedback);
    card.append(actions);
    elements.results.appendChild(card);
  });
}

function renderFeedback(sessionId, recipeId) {
  const wrapper = document.createElement("div");
  wrapper.className = "feedback";
  const up = document.createElement("button");
  const down = document.createElement("button");
  up.textContent = "👍";
  down.textContent = "👎";

  const saved = state.feedback[`${sessionId}:${recipeId}`];
  if (saved === 1) up.classList.add("selected");
  if (saved === -1) down.classList.add("selected");

  up.addEventListener("click", () => saveFeedback(sessionId, recipeId, 1));
  down.addEventListener("click", () => saveFeedback(sessionId, recipeId, -1));

  wrapper.append(up, down);
  return wrapper;
}

function saveFeedback(sessionId, recipeId, rating) {
  state.feedback[`${sessionId}:${recipeId}`] = rating;
  saveStorage();
  renderResults();
  renderHistory();
}

function renderHistory() {
  elements.historyList.innerHTML = "";
  if (state.sessions.length === 0) {
    elements.historyList.innerHTML = "<span class=\"subtle\">未有紀錄。</span>";
    return;
  }

  state.sessions.forEach((session) => {
    const wrapper = document.createElement("div");
    wrapper.className = "list-item";
    const details = document.createElement("div");
    const dateLabel = new Date(session.created_at).toLocaleString("zh-Hant", {
      dateStyle: "medium",
      timeStyle: "short",
    });
    details.innerHTML = `
      <h4>${dateLabel}</h4>
      <p>救到：${session.expiring_snapshot.map((item) => item.name).join("、")}</p>
      <p>偏好：${session.constraints.time_limit_min} 分鐘・${session.constraints.servings} 份</p>
    `;

    const openBtn = document.createElement("button");
    openBtn.textContent = "打開";
    openBtn.className = "ghost";
    openBtn.addEventListener("click", () => {
      state.activeSessionId = session.id;
      setView("home");
    });

    wrapper.append(details, openBtn);
    elements.historyList.appendChild(wrapper);
  });
}

function openRecipe(session, recipeId) {
  const recipe = session.ai_result.recipes.find((item) => item.recipe_id === recipeId);
  if (!recipe) return;
  elements.recipeDetail.innerHTML = "";
  const wrapper = document.createElement("div");
  wrapper.className = "recipe-detail";
  wrapper.innerHTML = `
    <h2>${recipe.title}</h2>
    <div class="badge-row">
      <span class="badge">${recipe.time_min} 分鐘</span>
      <span class="badge">難度 ${recipe.difficulty}/5</span>
    </div>
    <p class="rescues">救到：${recipe.rescues.join("、")}</p>
    <h3>為何推薦</h3>
    <ul>
      ${recipe.why_this.map((item) => `<li>${item}</li>`).join("")}
    </ul>
    <h3>食材使用</h3>
    <ul>
      ${recipe.ingredients_use.map((item) => `<li>${item.name}：${item.amount}</li>`).join("")}
    </ul>
    <h3>可選補齊</h3>
    <ul>
      ${recipe.missing_optional.map((item) => `<li>${item.name}：${item.amount}</li>`).join("")}
    </ul>
    <h3>替代方案</h3>
    <ul>
      ${recipe.substitutes
        .map((item) => `<li>${item.if_missing} → ${item.use_instead}</li>`)
        .join("")}
    </ul>
    <h3>工具</h3>
    <p>${recipe.tools.join("、")}</p>
    <h3>步驟</h3>
    <div class="timeline">
      ${recipe.steps
        .map((step) => `<div class="timeline-item">${step.min} 分鐘・${step.text}</div>`)
        .join("")}
    </div>
    <p><strong>食安提醒：</strong>${recipe.food_safety_note}</p>
  `;

  const actions = document.createElement("div");
  actions.className = "actions";
  const cookedButton = document.createElement("button");
  cookedButton.className = "primary";
  cookedButton.textContent = "煮咗";
  const feedback = renderFeedback(session.id, recipe.recipe_id);
  actions.append(cookedButton, feedback);
  wrapper.appendChild(actions);
  elements.recipeDetail.appendChild(wrapper);
  setView("recipe");
}

function render() {
  renderPantryList();
  renderExpiringChips();
  renderHistory();
  renderResults();
}

function initListeners() {
  elements.navButtons.forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });

  elements.savePantry.addEventListener("click", (event) => {
    event.preventDefault();
    savePantryItem();
  });

  elements.resetPantry.addEventListener("click", (event) => {
    event.preventDefault();
    resetPantryForm();
  });

  elements.clearFridgeButton.addEventListener("click", () => {
    elements.recommendationStatus.textContent = "生成建議中...";
    const session = createSession();
    if (session) {
      elements.recommendationStatus.textContent = "已生成 3 個方案。";
      elements.rerollButton.disabled = false;
      renderResults();
    }
  });

  elements.rerollButton.addEventListener("click", () => {
    elements.recommendationStatus.textContent = "再生成一次...";
    const session = createSession();
    if (session) {
      elements.recommendationStatus.textContent = "已重新生成 3 個方案。";
      renderResults();
    }
  });

  elements.backToResults.addEventListener("click", () => setView("home"));
}

loadStorage();
initListeners();
render();
