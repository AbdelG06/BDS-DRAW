(() => {
  "use strict";

  const teams = [
    { name: "FAVELA", logo: "favela.PNG", logoScale: 1.16 },
    { name: "Eibar", logo: "EIBAR.PNG" },
    { name: "M7", logo: "M7.PNG" },
    { name: "JET-7", logo: "Jet7.PNG", logoScale: 1.5 },
    { name: "Vortex FC", logo: "Vortex Fc.PNG" },
    { name: "Atlatico", logo: "ATLATICO.PNG", logoScale: 1.2 },
    { name: "CULERS", logo: "culers.png" },
    { name: "FC DECKO", logo: "fc_decko_logo_transparent_pro.png" },
    { name: "Eagles", logo: "eagles.PNG" },
    { name: "Pulgas", logo: "PUBLGAS FC.PNG" },
    { name: "Black Panthers", logo: "blackPanthers.PNG" },
    { name: "Les Gof", logo: "LESGOF.PNG" },
    { name: "The Kings", logo: "thekings.PNG", logoScale: 1.3 },
    { name: "GialloNero", logo: "Giallo NEro.PNG" },
    { name: "Black Boys", logo: "Blackboys.PNG" },
    { name: "XMeta Gang", logo: "x_meta_gang.png", logoScale: 1.14 }
  ];
  const teamByName = new Map(teams.map((team) => [team.name, team]));
  const groupNames = ["A", "B", "C", "D"];
  const storageKey = "bds-manual-group-draw-v3";

  const ui = {
    groups: document.getElementById("groups-grid"),
    teamGrid: document.getElementById("team-grid"),
    availableCount: document.getElementById("available-count"),
    progress: document.getElementById("progress-value"),
    progressFill: document.getElementById("progress-fill"),
    progressTrack: document.querySelector(".progress-track"),
    competition: document.getElementById("competition-name"),
    status: document.getElementById("status-message"),
    selectionHint: document.getElementById("selection-hint"),
    undo: document.getElementById("undo-button"),
    fullscreen: document.getElementById("fullscreen-button"),
    reset: document.getElementById("reset-button"),
    export: document.getElementById("export-button"),
    format: document.getElementById("export-format"),
    completion: document.getElementById("completion-banner"),
    ghost: document.getElementById("drag-ghost")
  };

  let state = {
    competition: "BDS FOOTBALL TOURNAMENT",
    groups: createEmptyGroups(),
    history: []
  };
  let selected = null;
  let drag = null;

  function placedNames(groups = state.groups) {
    return groupNames.flatMap((group) => groups[group].filter(Boolean));
  }

  function createEmptyGroups() {
    return Object.fromEntries(groupNames.map((group) => [group, [null, null, null, null]]));
  }

  function validState(value) {
    if (!value || typeof value.competition !== "string" || !value.groups || !Array.isArray(value.history)) return false;
    if (!groupNames.every((group) => Array.isArray(value.groups[group]) &&
      value.groups[group].length === 4 &&
      value.groups[group].every((name) => name === null || teamByName.has(name))
    )) return false;
    const placed = placedNames(value.groups);
    if (new Set(placed).size !== placed.length || placed.some((name) => !teamByName.has(name))) return false;
    return value.history.every((snapshot) => {
      if (!snapshot?.groups || !groupNames.every((group) =>
        Array.isArray(snapshot.groups[group]) &&
        snapshot.groups[group].length === 4 &&
        snapshot.groups[group].every((name) => name === null || teamByName.has(name))
      )) return false;
      const previous = placedNames(snapshot.groups);
      return new Set(previous).size === previous.length && previous.every((name) => teamByName.has(name));
    });
  }

  function setStatus(message) {
    ui.status.textContent = message;
  }

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch (error) {
      console.error("La sauvegarde locale a échoué.", error);
      setStatus("Sauvegarde impossible — vérifiez l’espace disponible dans le navigateur.");
    }
  }

  function restore() {
    try {
      const saved = localStorage.getItem(storageKey);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (!validState(parsed)) {
        localStorage.removeItem(storageKey);
        setStatus("Une sauvegarde invalide a été réinitialisée.");
        return;
      }
      state = {
        competition: parsed.competition.slice(0, 48) || "BDS FOOTBALL TOURNAMENT",
        groups: Object.fromEntries(groupNames.map((group) => [group, [...parsed.groups[group]]])),
        history: parsed.history.slice(-60).map((snapshot) => ({
          groups: Object.fromEntries(groupNames.map((group) => [group, [...snapshot.groups[group]]]))
        }))
      };
      setStatus("Tirage restauré depuis la sauvegarde locale.");
    } catch (error) {
      console.error("La sauvegarde locale n’a pas pu être lue.", error);
      setStatus("La sauvegarde locale n’a pas pu être lue.");
    }
  }

  function makeGroup(group) {
    const card = document.createElement("article");
    card.className = "group-card";
    card.dataset.group = group;
    card.innerHTML = `
      <header class="group-head">
        <div class="group-name"><span class="group-letter">${group}</span><h3>GROUPE ${group}</h3></div>
        <span class="group-count"><strong>0</strong> / 4</span>
      </header>
      <div class="slot-list"></div>`;
    const slots = card.querySelector(".slot-list");
    for (let position = 1; position <= 4; position += 1) {
      const slot = document.createElement("div");
      slot.className = "drop-slot is-empty";
      slot.setAttribute("role", "button");
      slot.tabIndex = 0;
      slot.dataset.group = group;
      slot.dataset.position = String(position);
      slot.setAttribute("aria-label", `Groupe ${group}, emplacement ${position}, vide`);
      slot.innerHTML = `<span class="slot-number">${String(position).padStart(2, "0")}</span><span class="slot-placeholder">Déposer ici</span>`;
      slots.append(slot);
    }
    return card;
  }

  function buildGroups() {
    ui.groups.replaceChildren(...groupNames.map(makeGroup));
  }

  function renderGroups() {
    groupNames.forEach((group) => {
      const card = ui.groups.querySelector(`.group-card[data-group="${group}"]`);
      const slots = [...card.querySelectorAll(".drop-slot")];
      const placed = state.groups[group];
      const count = placed.filter(Boolean).length;
      card.classList.toggle("is-complete", count === 4);
      card.querySelector(".group-count strong").textContent = String(count);
      slots.forEach((slot, index) => {
        const teamName = placed[index];
        slot.classList.remove("is-filled", "is-empty", "is-selected", "is-valid", "is-hover", "is-invalid");
        slot.replaceChildren();
        const number = document.createElement("span");
        number.className = "slot-number";
        number.textContent = String(index + 1).padStart(2, "0");
        slot.append(number);
        if (teamName) {
          const team = teamByName.get(teamName);
          const logoFrame = document.createElement("span");
          logoFrame.className = "team-logo-frame slot-logo-frame";
          const logo = document.createElement("img");
          logo.className = "slot-logo";
          logo.src = team.logo;
          logo.alt = "";
          logo.decoding = "async";
          logo.dataset.teamLogo = team.name;
          logo.style.setProperty("--logo-scale", String(team.logoScale || 1));
          logoFrame.append(logo);
          const name = document.createElement("span");
          name.className = "slot-team-name";
          name.textContent = team.name;
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "remove-team";
          remove.dataset.removeTeam = team.name;
          remove.setAttribute("role", "button");
          remove.setAttribute("tabindex", "0");
          remove.setAttribute("aria-label", `Retirer ${team.name} du groupe ${group}`);
          remove.textContent = "×";
          slot.append(logoFrame, name, remove);
          slot.classList.add("is-filled");
          slot.setAttribute("aria-label", `${team.name}, groupe ${group}, emplacement ${index + 1}. Cliquer pour sélectionner et déplacer.`);
          slot.dataset.team = teamName;
          slot.dataset.sourceGroup = group;
          if (selected?.name === teamName) slot.classList.add("is-selected");
        } else {
          const placeholder = document.createElement("span");
          placeholder.className = "slot-placeholder";
          placeholder.textContent = "Déposer ici";
          slot.append(placeholder);
          slot.classList.add("is-empty");
          slot.removeAttribute("data-team");
          slot.removeAttribute("data-source-group");
          slot.setAttribute("aria-label", `Groupe ${group}, emplacement ${index + 1}, libre`);
          if (selected) slot.classList.add("is-valid");
        }
      });
    });
  }

  function renderTeamPool() {
    const used = new Set(placedNames());
    const available = teams.filter((team) => !used.has(team.name));
    ui.availableCount.textContent = String(available.length);
    ui.teamGrid.replaceChildren(...available.map((team, index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "team-card";
      card.dataset.team = team.name;
      card.dataset.draggableName = team.name;
      card.style.animationDelay = `${Math.min(index * 24, 250)}ms`;
      card.setAttribute("aria-pressed", String(selected?.name === team.name));
      card.setAttribute("aria-label", `${team.name}, équipe disponible. Cliquer pour sélectionner ou faire glisser vers un groupe.`);
      const logo = document.createElement("img");
      logo.src = team.logo;
      logo.alt = "";
      logo.loading = "eager";
      logo.decoding = "async";
      logo.dataset.teamLogo = team.name;
      logo.style.setProperty("--logo-scale", String(team.logoScale || 1));
      const logoFrame = document.createElement("span");
      logoFrame.className = "team-logo-frame";
      logoFrame.append(logo);
      const name = document.createElement("span");
      name.textContent = team.name;
      card.append(logoFrame, name);
      if (selected?.name === team.name) card.classList.add("is-selected");
      return card;
    }));
  }

  function updateProgress() {
    const count = placedNames().length;
    ui.progress.innerHTML = `${count} <span>/ 16</span>`;
    ui.progressTrack.setAttribute("aria-valuenow", String(count));
    ui.progressFill.style.width = `${(count / teams.length) * 100}%`;
    ui.undo.disabled = state.history.length === 0;
    ui.export.disabled = count !== 16;
    ui.completion.hidden = count !== 16;
    if (count === 16) document.body.classList.add("draw-complete");
    else document.body.classList.remove("draw-complete");
  }

  function render() {
    renderGroups();
    renderTeamPool();
    updateProgress();
    ui.competition.value = state.competition;
    if (selected) {
      ui.selectionHint.textContent = selected.sourceGroup
        ? `${selected.name} sélectionnée · cliquez sur un emplacement libre pour déplacer.`
        : `${selected.name} sélectionnée · choisissez son groupe.`;
      ui.selectionHint.classList.add("has-selection");
    } else {
      ui.selectionHint.textContent = "Sélectionnez un club, puis déposez-le dans un groupe.";
      ui.selectionHint.classList.remove("has-selection");
    }
  }

  function checkpoint() {
    state.history.push({ groups: Object.fromEntries(groupNames.map((group) => [group, [...state.groups[group]]])) });
    if (state.history.length > 60) state.history.shift();
  }

  function placeTeam(name, targetGroup, targetPosition, sourceGroup = null) {
    const targetIndex = Number(targetPosition) - 1;
    if (!teamByName.has(name) || !groupNames.includes(targetGroup) || !Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex > 3) return false;
    const existingGroup = groupNames.find((group) => state.groups[group].includes(name));
    if (existingGroup && sourceGroup !== existingGroup) {
      setStatus(`${name} est déjà placé dans le groupe ${existingGroup}. Sélectionnez-le depuis ce groupe pour le déplacer.`);
      return false;
    }
    const destinationTeam = state.groups[targetGroup][targetIndex];
    if (destinationTeam && destinationTeam !== name) {
      const occupiedSlot = ui.groups.querySelector(`.drop-slot[data-group="${targetGroup}"][data-position="${targetPosition}"]`);
      occupiedSlot?.classList.add("is-invalid");
      setStatus(`Groupe ${targetGroup}, position ${targetPosition} déjà occupé par ${destinationTeam}. Aucune équipe n’a été déplacée.`);
      return false;
    }
    const currentPosition = existingGroup ? state.groups[existingGroup].indexOf(name) : -1;
    if (existingGroup === targetGroup && currentPosition === targetIndex) {
      selected = null;
      render();
      setStatus(`${name} reste dans le groupe ${targetGroup}, position ${targetPosition}.`);
      return true;
    }
    checkpoint();
    if (existingGroup) {
      state.groups[existingGroup][currentPosition] = null;
    }
    state.groups[targetGroup][targetIndex] = name;
    selected = null;
    render();
    persist();
    const isComplete = state.groups[targetGroup].filter(Boolean).length === 4;
    setStatus(isComplete
      ? `Groupe ${targetGroup} complet — ses quatre équipes sont confirmées.`
      : `${name} placé dans le groupe ${targetGroup}, position ${targetPosition}.`);
    return true;
  }

  function removeTeam(name) {
    const sourceGroup = groupNames.find((group) => state.groups[group].includes(name));
    if (!sourceGroup) return;
    checkpoint();
    const sourcePosition = state.groups[sourceGroup].indexOf(name);
    state.groups[sourceGroup][sourcePosition] = null;
    selected = null;
    render();
    persist();
    setStatus(`${name} retiré du groupe ${sourceGroup} et rendu aux équipes disponibles.`);
  }

  function undo() {
    const snapshot = state.history.pop();
    if (!snapshot) return;
    state.groups = Object.fromEntries(groupNames.map((group) => [group, [...snapshot.groups[group]]]));
    selected = null;
    render();
    persist();
    setStatus("Dernier changement annulé.");
  }

  function setSelection(name, sourceGroup = null) {
    if (!teamByName.has(name)) return;
    if (selected?.name === name) {
      selected = null;
      setStatus("Sélection annulée.");
    } else {
      selected = { name, sourceGroup };
      setStatus(sourceGroup
        ? `${name} sélectionnée dans le groupe ${sourceGroup} — choisissez un emplacement libre pour la déplacer.`
        : `${name} sélectionnée — choisissez un emplacement libre dans un groupe.`);
    }
    render();
  }

  function clearDropHighlights() {
    ui.groups.querySelectorAll(".is-drop-target, .is-hover").forEach((element) => element.classList.remove("is-drop-target", "is-hover"));
  }

  function markDropTargets(pointerTarget = null) {
    clearDropHighlights();
    ui.groups.querySelectorAll(".group-card").forEach((card) => {
      const group = card.dataset.group;
      const hasEmptyPosition = card.querySelector(".drop-slot.is-empty") !== null;
      card.classList.toggle("is-drop-target", hasEmptyPosition);
      card.querySelectorAll(".drop-slot").forEach((slot) => {
        const valid = slot.classList.contains("is-empty");
        slot.classList.toggle("is-valid", valid);
        if (valid && pointerTarget === slot) slot.classList.add("is-hover");
      });
    });
  }

  function buildGhost(name, x, y) {
    const team = teamByName.get(name);
    const image = document.createElement("img");
    image.src = team.logo;
    image.alt = "";
    const label = document.createElement("span");
    label.textContent = team.name;
    ui.ghost.replaceChildren(image, label);
    ui.ghost.hidden = false;
    ui.ghost.style.left = `${x}px`;
    ui.ghost.style.top = `${y}px`;
    document.body.classList.add("is-dragging");
  }

  function finishPointerDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const current = drag;
    drag = null;
    clearDropHighlights();
    ui.ghost.hidden = true;
    document.body.classList.remove("is-dragging");
    if (!current.active) return;
    document.querySelectorAll(".is-dragging").forEach((node) => node.classList.remove("is-dragging"));
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".drop-slot");
    if (target?.classList.contains("is-empty")) {
      placeTeam(current.name, target.dataset.group, target.dataset.position, current.sourceGroup);
    } else if (target?.dataset.team) {
      target.classList.add("is-invalid");
      setStatus(`Case occupée par ${target.dataset.team}. Aucune équipe n’a été déplacée.`);
    } else {
      setStatus("Aucun emplacement valide sélectionné — le tirage n’a pas été modifié.");
    }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch (error) {
      console.error("Le mode plein écran n’a pas pu être activé.", error);
      setStatus("Le plein écran n’est pas disponible dans ce navigateur.");
    }
  }

  function updateFullscreenLabel() {
    const active = Boolean(document.fullscreenElement);
    ui.fullscreen.querySelector(".tool-label").textContent = active ? "QUITTER PLEIN ÉCRAN" : "MODE PLEIN ÉCRAN";
    ui.fullscreen.setAttribute("aria-label", active ? "Quitter le mode plein écran" : "Activer le mode plein écran");
  }

  function loadImage(path, name) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Logo introuvable ou illisible pour ${name} : ${path}`));
      image.src = path;
    });
  }

  async function loadAllLogos() {
    const results = await Promise.allSettled(teams.map((team) => loadImage(team.logo, team.name)));
    const failures = results.flatMap((result) => result.status === "rejected" ? [result.reason.message] : []);
    if (failures.length) {
      setStatus(`Ressources manquantes : ${failures.join(" · ")}`);
      console.error("Des logos d’équipes sont introuvables.", failures);
      return null;
    }
    return Object.fromEntries(teams.map((team, index) => [team.name, results[index].value]));
  }

  function roundedRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  }

  function drawContainedImage(context, image, x, y, width, height) {
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
  }

  function drawTerrainCover(context, image, width, height) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const sourceWidth = width / scale;
    const sourceHeight = height / scale;
    const sourceX = (image.naturalWidth - sourceWidth) / 2;
    const sourceY = (image.naturalHeight - sourceHeight) * .56;
    context.save();
    context.globalAlpha = .3;
    context.filter = "blur(2px) saturate(.78) brightness(.76)";
    context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
    context.restore();
  }

  function drawPoster(context, logos, format, bds, terrain, width, height) {
    const portrait = format.startsWith("portrait");
    const gold = "#efc96a";
    const goldLight = "#ffe09a";
    context.fillStyle = "#071329";
    context.fillRect(0, 0, width, height);
    drawTerrainCover(context, terrain, width, height);

    const blueGlow = context.createRadialGradient(width * .5, height * .16, 0, width * .5, height * .16, height * .8);
    blueGlow.addColorStop(0, "rgba(31, 72, 131, .35)");
    blueGlow.addColorStop(1, "rgba(4, 11, 25, 0)");
    context.fillStyle = blueGlow;
    context.fillRect(0, 0, width, height);

    const shade = context.createLinearGradient(0, 0, 0, height);
    shade.addColorStop(0, "rgba(4, 11, 25, .48)");
    shade.addColorStop(.58, "rgba(4, 11, 25, .58)");
    shade.addColorStop(1, "rgba(3, 8, 18, .78)");
    context.fillStyle = shade;
    context.fillRect(0, 0, width, height);

    const vignette = context.createRadialGradient(width / 2, height / 2, height * .2, width / 2, height / 2, height * .86);
    vignette.addColorStop(0, "rgba(3, 9, 21, 0)");
    vignette.addColorStop(1, "rgba(2, 7, 17, .48)");
    context.fillStyle = vignette;
    context.fillRect(0, 0, width, height);

    const margin = portrait ? 54 : 88;
    const logoSize = portrait ? 88 : 112;
    const logoX = margin;
    const logoY = portrait ? 30 : 36;
    context.save();
    context.shadowColor = "rgba(0, 0, 0, .45)";
    context.shadowBlur = 20;
    context.shadowOffsetY = 7;
    context.beginPath();
    context.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
    context.restore();
    context.save();
    context.beginPath();
    context.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2 - 4, 0, Math.PI * 2);
    context.clip();
    drawContainedImage(context, bds, logoX + 4, logoY + 4, logoSize - 8, logoSize - 8);
    context.restore();
    context.beginPath();
    context.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2 - 1, 0, Math.PI * 2);
    context.strokeStyle = "rgba(239, 201, 106, .84)";
    context.lineWidth = 2;
    context.stroke();

    const titleCenter = width / 2;
    context.textAlign = "center";
    context.textBaseline = "alphabetic";
    context.fillStyle = goldLight;
    context.font = `700 ${portrait ? 19 : 23}px Inter, "Segoe UI", Arial, sans-serif`;
    context.letterSpacing = portrait ? "3px" : "4px";
    context.fillText(state.competition.toUpperCase(), titleCenter, portrait ? 53 : 59, width - margin * 2 - logoSize - 36);

    context.fillStyle = "#f5f7fb";
    context.font = `800 ${portrait ? 43 : 62}px Inter, "Segoe UI", Arial, sans-serif`;
    context.letterSpacing = portrait ? "1px" : "2px";
    context.fillText("OFFICIAL GROUP DRAW", titleCenter, portrait ? 116 : 128, width - margin * 2);

    context.fillStyle = gold;
    context.font = `700 ${portrait ? 15 : 18}px Inter, "Segoe UI", Arial, sans-serif`;
    context.letterSpacing = portrait ? "3px" : "4px";
    context.fillText("THE GROUPS ARE SET", titleCenter, portrait ? 154 : 166);

    context.strokeStyle = "rgba(239, 201, 106, .35)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(titleCenter - (portrait ? 120 : 170), portrait ? 177 : 190);
    context.lineTo(titleCenter + (portrait ? 120 : 170), portrait ? 177 : 190);
    context.stroke();

    const gridX = margin;
    const gridY = portrait ? 214 : 222;
    const gridWidth = width - margin * 2;
    const gridBottom = 50;
    const columns = portrait ? 2 : 4;
    const rows = portrait ? 2 : 1;
    const gap = portrait ? 18 : 22;
    const cardWidth = (gridWidth - gap * (columns - 1)) / columns;
    const cardHeight = (height - gridY - gridBottom - gap * (rows - 1)) / rows;

    groupNames.forEach((group, groupIndex) => {
      const column = groupIndex % columns;
      const row = Math.floor(groupIndex / columns);
      const x = gridX + column * (cardWidth + gap);
      const y = gridY + row * (cardHeight + gap);
      context.save();
      context.shadowColor = "rgba(0, 0, 0, .34)";
      context.shadowBlur = portrait ? 18 : 24;
      context.shadowOffsetY = 8;
      roundedRect(context, x, y, cardWidth, cardHeight, 18);
      context.fillStyle = "rgba(9, 23, 44, .9)";
      context.fill();
      context.restore();

      roundedRect(context, x, y, cardWidth, cardHeight, 18);
      context.strokeStyle = "rgba(190, 207, 234, .22)";
      context.lineWidth = 1.5;
      context.stroke();
      const stripe = context.createLinearGradient(x, y, x + cardWidth, y);
      stripe.addColorStop(0, "rgba(239, 201, 106, .15)");
      stripe.addColorStop(.5, "rgba(255, 224, 154, .92)");
      stripe.addColorStop(1, "rgba(239, 201, 106, .15)");
      context.fillStyle = stripe;
      context.fillRect(x + 20, y + 1, cardWidth - 40, 3);

      const badgeSize = portrait ? 42 : 48;
      const badgeX = x + 22;
      const badgeY = y + 20;
      roundedRect(context, badgeX, badgeY, badgeSize, badgeSize, 12);
      const badgeGradient = context.createLinearGradient(badgeX, badgeY, badgeX + badgeSize, badgeY + badgeSize);
      badgeGradient.addColorStop(0, goldLight);
      badgeGradient.addColorStop(1, "#c89b48");
      context.fillStyle = badgeGradient;
      context.fill();
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "#101827";
      context.font = `800 ${portrait ? 22 : 25}px Inter, "Segoe UI", Arial, sans-serif`;
      context.letterSpacing = "0px";
      context.fillText(group, badgeX + badgeSize / 2, badgeY + badgeSize / 2 + 1);

      context.textAlign = "left";
      context.textBaseline = "alphabetic";
      context.fillStyle = "#f5f7fb";
      context.font = `800 ${portrait ? 22 : 26}px Inter, "Segoe UI", Arial, sans-serif`;
      context.letterSpacing = "1px";
      context.fillText(`GROUP ${group}`, badgeX + badgeSize + 14, badgeY + badgeSize / 2 + (portrait ? 8 : 9));
      context.textAlign = "right";
      context.fillStyle = gold;
      context.font = `700 ${portrait ? 11 : 13}px Inter, "Segoe UI", Arial, sans-serif`;
      context.letterSpacing = portrait ? "1px" : "2px";
      context.fillText("04 TEAMS", x + cardWidth - 22, badgeY + badgeSize / 2 + 5);

      const headerBottom = y + (portrait ? 78 : 91);
      context.strokeStyle = "rgba(190, 207, 234, .18)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x + 18, headerBottom);
      context.lineTo(x + cardWidth - 18, headerBottom);
      context.stroke();

      const rowTop = headerBottom + (portrait ? 9 : 12);
      const rowHeight = (y + cardHeight - 14 - rowTop) / 4;
      const rowInset = portrait ? 12 : 14;
      const numberWidth = portrait ? 26 : 30;
      const logoBox = Math.min(portrait ? 62 : 82, rowHeight * .64);
      const fontSize = portrait ? 21 : 26;

      state.groups[group].forEach((teamName, teamIndex) => {
        const team = teamByName.get(teamName);
        const rowY = rowTop + teamIndex * rowHeight;
        const innerHeight = rowHeight - (portrait ? 5 : 7);
        const rowX = x + rowInset;
        const rowBoxY = rowY + (rowHeight - innerHeight) / 2;
        roundedRect(context, rowX, rowBoxY, cardWidth - rowInset * 2, innerHeight, 10);
        context.fillStyle = teamIndex % 2 === 0 ? "rgba(255, 255, 255, .055)" : "rgba(255, 255, 255, .028)";
        context.fill();
        context.strokeStyle = "rgba(164, 182, 210, .13)";
        context.lineWidth = 1;
        context.stroke();

        const centerY = rowY + rowHeight / 2;
        const numberX = rowX + (portrait ? 7 : 9);
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillStyle = "rgba(239, 201, 106, .78)";
        context.font = `700 ${portrait ? 12 : 14}px Inter, "Segoe UI", Arial, sans-serif`;
        context.letterSpacing = "0px";
        context.fillText(String(teamIndex + 1).padStart(2, "0"), numberX + numberWidth / 2, centerY);

        const imageX = rowX + numberWidth + (portrait ? 3 : 7);
        const imageY = centerY - logoBox / 2;
        roundedRect(context, imageX, imageY, logoBox, logoBox, 10);
        context.fillStyle = "#f7f8fb";
        context.fill();
        context.save();
        roundedRect(context, imageX + 3, imageY + 3, logoBox - 6, logoBox - 6, 8);
        context.clip();
        drawContainedImage(context, logos[teamName], imageX + 4, imageY + 4, logoBox - 8, logoBox - 8);
        context.restore();

        const textX = imageX + logoBox + (portrait ? 13 : 17);
        const textWidth = x + cardWidth - rowInset - textX;
        context.textAlign = "left";
        context.textBaseline = "middle";
        context.fillStyle = "#f5f7fb";
        context.font = `700 ${fontSize}px Inter, "Segoe UI", Arial, sans-serif`;
        context.letterSpacing = "0px";
        context.fillText(team.name, textX, centerY, textWidth);
      });
    });

    context.textAlign = "center";
    context.textBaseline = "alphabetic";
    context.fillStyle = "rgba(220, 228, 242, .68)";
    context.font = `700 ${portrait ? 10 : 12}px Inter, "Segoe UI", Arial, sans-serif`;
    context.letterSpacing = portrait ? "2px" : "3px";
    context.fillText("BDSF  ·  OFFICIAL TOURNAMENT RESULTS", width / 2, height - (portrait ? 20 : 18));
  }

  async function exportImage() {
    ui.export.disabled = true;
    setStatus("Vérification des images et préparation de l’affiche haute résolution…");
    try {
      const [logos, bds, terrain] = await Promise.all([
        loadAllLogos(),
        loadImage("bdslogo.PNG", "BDS"),
        loadImage("backround terrain.PNG", "terrain du tournoi")
      ]);
      const format = ui.format.value;
      const presets = {
        landscape: { width: 1920, height: 1080, scale: 1, suffix: "landscape" },
        portrait: { width: 1080, height: 1350, scale: 1, suffix: "instagram" },
        "landscape-4k": { width: 1920, height: 1080, scale: 2, suffix: "4k-landscape" },
        "portrait-2x": { width: 1080, height: 1350, scale: 2, suffix: "instagram-2x" }
      };
      const preset = presets[format];
      if (!logos) throw new Error("Export annulé : un ou plusieurs logos d’équipe sont introuvables.");
      if (!preset) throw new Error("Format d’exportation non reconnu.");
      const canvas = document.createElement("canvas");
      canvas.width = preset.width * preset.scale;
      canvas.height = preset.height * preset.scale;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Le navigateur ne peut pas créer l’image PNG.");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.scale(preset.scale, preset.scale);
      drawPoster(context, logos, format, bds, terrain, preset.width, preset.height);
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => result
          ? resolve(result)
          : reject(new Error("La création PNG a échoué.")), "image/png");
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `BDSF-Official-Group-Draw-${preset.suffix}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus(`Affiche PNG exportée : ${canvas.width} × ${canvas.height} pixels.`);
    } catch (error) {
      console.error("Export PNG impossible.", error);
      setStatus(error.message || "L’export PNG a échoué.");
    } finally {
      ui.export.disabled = placedNames().length !== 16;
    }
  }

  ui.teamGrid.addEventListener("click", (event) => {
    const card = event.target.closest(".team-card");
    if (!card) return;
    setSelection(card.dataset.team);
  });

  ui.groups.addEventListener("click", (event) => {
    const removeButton = event.target.closest("[data-remove-team]");
    if (removeButton) {
      event.stopPropagation();
      removeTeam(removeButton.dataset.removeTeam);
      return;
    }
    const slot = event.target.closest(".drop-slot");
    if (!slot) return;
    if (selected && slot.classList.contains("is-empty")) {
      placeTeam(selected.name, slot.dataset.group, slot.dataset.position, selected.sourceGroup);
      return;
    }
    if (selected && slot.dataset.team) {
      slot.classList.add("is-invalid");
      setStatus(`Groupe ${slot.dataset.group}, position ${slot.dataset.position} déjà occupé par ${slot.dataset.team}. Aucune équipe n’a été déplacée.`);
      return;
    }
    if (slot.dataset.team) setSelection(slot.dataset.team, slot.dataset.sourceGroup);
    else if (!selected) setStatus(`Emplacement libre dans le groupe ${slot.dataset.group}. Sélectionnez d’abord une équipe.`);
  });

  ui.groups.addEventListener("keydown", (event) => {
    const remove = event.target.closest("[data-remove-team]");
    if (remove && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      removeTeam(remove.dataset.removeTeam);
      return;
    }
    const slot = event.target.closest(".drop-slot");
    if (slot && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      slot.click();
    }
  });

  document.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const source = event.target.closest("[data-draggable-name], .drop-slot.is-filled");
    if (!source || event.target.closest("[data-remove-team]")) return;
    const name = source.dataset.draggableName || source.dataset.team;
    if (!name) return;
    drag = {
      name,
      sourceGroup: source.dataset.sourceGroup || null,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      source
    };
  });

  document.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 7) {
      drag.active = true;
      drag.source.classList.add("is-dragging");
      buildGhost(drag.name, event.clientX, event.clientY);
      markDropTargets();
    }
    if (!drag.active) return;
    ui.ghost.style.left = `${event.clientX}px`;
    ui.ghost.style.top = `${event.clientY}px`;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".drop-slot.is-empty");
    markDropTargets(target);
  });

  document.addEventListener("pointerup", finishPointerDrag);
  document.addEventListener("pointercancel", finishPointerDrag);

  ui.undo.addEventListener("click", undo);
  ui.competition.addEventListener("input", () => {
    state.competition = ui.competition.value.slice(0, 48);
    persist();
  });
  ui.fullscreen.addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", updateFullscreenLabel);
  ui.reset.addEventListener("click", () => {
    if (!window.confirm("Réinitialiser complètement le tirage ? Toutes les équipes seront replacées dans le bol.")) return;
    state.groups = createEmptyGroups();
    state.history = [];
    selected = null;
    render();
    persist();
    setStatus("Tirage réinitialisé — les 16 équipes sont disponibles.");
  });
  ui.export.addEventListener("click", exportImage);
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undo();
    }
    if (event.key === "Escape" && selected) {
      selected = null;
      render();
      setStatus("Sélection annulée.");
    }
  });

  function validateAssets() {
    const failures = [];
    document.querySelectorAll("img[data-asset], img[data-team-logo]").forEach((image) => {
      image.addEventListener("error", () => {
        const label = image.dataset.asset || image.dataset.teamLogo;
        const message = `Logo introuvable ou illisible : ${label} (${image.getAttribute("src")})`;
        setStatus(message);
        console.error(message);
      }, { once: true });
      if (image.complete && image.naturalWidth === 0) {
        failures.push(image.dataset.asset || image.dataset.teamLogo);
      }
    });
    if (failures.length) setStatus(`Logos introuvables : ${failures.join(", ")}`);
  }

  function init() {
    restore();
    buildGroups();
    render();
    validateAssets();
  }

  init();
})();
