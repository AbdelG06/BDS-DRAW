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
  const pots = [
    { letter: "A", teams: ["Eagles", "JET-7", "Black Boys", "The Kings"] },
    { letter: "B", teams: ["Les Gof", "CULERS", "M7", "FAVELA"] },
    { letter: "C", teams: ["GialloNero", "XMeta Gang", "Pulgas", "Black Panthers"] },
    { letter: "D", teams: ["Eibar", "Atlatico", "FC DECKO", "Vortex FC"] }
  ];
  const teamPot = new Map(pots.flatMap((pot) => pot.teams.map((name) => [name, pot.letter])));
  const groupNames = ["A", "B", "C", "D"];
  const storageKey = "bds-digital-group-draw-v5";

  const ui = {
    groups: document.getElementById("groups-grid"),
    progress: document.getElementById("progress-value"),
    progressFill: document.getElementById("progress-fill"),
    progressTrack: document.querySelector(".progress-track"),
    competition: document.getElementById("competition-name"),
    status: document.getElementById("status-message"),
    selectionHint: document.getElementById("selection-hint"),
    fullscreen: document.getElementById("fullscreen-button"),
    reset: document.getElementById("reset-button"),
    export: document.getElementById("export-button"),
    format: document.getElementById("export-format"),
    stage: document.querySelector(".draw-stage"),
    subtitle: document.getElementById("stage-subtitle"),
    potTitle: document.getElementById("pot-title"),
    potsSummary: document.getElementById("pots-summary"),
    revealLogo: document.getElementById("reveal-logo-wrap"),
    revealLabel: document.getElementById("reveal-label"),
    revealTeam: document.getElementById("reveal-team"),
    revealGroup: document.getElementById("reveal-group"),
    start: document.getElementById("start-draw-button"),
    automatic: document.getElementById("auto-draw-button"),
    potNext: document.getElementById("pot-next-button"),
    next: document.getElementById("next-team-button"),
    pause: document.getElementById("pause-draw-button"),
    resume: document.getElementById("resume-draw-button"),
    interval: document.getElementById("reveal-interval"),
    sound: document.getElementById("sound-toggle")
  };

  let state = {
    competition: "BDS FOOTBALL TOURNAMENT",
    pots: potSnapshot(),
    groups: createEmptyGroups(),
    assignments: [],
    nextIndex: 0,
    drawStatus: "idle",
    drawMode: "controlled",
    phase: "idle",
    currentTeam: null,
    potReady: true,
    interval: 4000
  };

  let drawTimer = null;
  let audioContext = null;
  let soundEnabled = false;
  let persistenceError = false;
  const revealDuration = 1450;

  function placedNames(groups = state.groups) {
    return groupNames.flatMap((group) => groups[group].filter(Boolean));
  }

  function createEmptyGroups() {
    return Object.fromEntries(groupNames.map((group) => [group, [null, null, null, null]]));
  }

  function potSnapshot() {
    return Object.fromEntries(pots.map(({ letter, teams: potTeams }) => [letter, [...potTeams]]));
  }

  function hasFixedPots(snapshot) {
    return Boolean(snapshot && pots.every(({ letter, teams: potTeams }) =>
      Array.isArray(snapshot[letter]) &&
      snapshot[letter].length === potTeams.length &&
      snapshot[letter].every((name, index) => name === potTeams[index])
    ));
  }

  function validateFinalDraw(assignments = state.assignments, groups = state.groups, nextIndex = state.nextIndex) {
    const errors = [];
    const names = assignments.map((assignment) => assignment.name);
    if (assignments.length !== teams.length || nextIndex !== teams.length) errors.push("le tirage ne contient pas 16 affectations");
    if (new Set(names).size !== teams.length) errors.push("une équipe est dupliquée ou absente");
    if (teams.some((team) => names.filter((name) => name === team.name).length !== 1)) errors.push("la liste des équipes ne correspond pas au tirage");
    if (assignments.some((assignment) => !teamByName.has(assignment.name) ||
      !groupNames.includes(assignment.group) || teamPot.get(assignment.name) !== assignment.pot)) {
      errors.push("une équipe est affectée à un pot incorrect");
    }
    groupNames.forEach((group) => {
      if (groups[group].filter(Boolean).length !== 4) errors.push(`le groupe ${group} ne contient pas quatre équipes`);
      pots.forEach((pot) => {
        const count = assignments.filter((assignment) => assignment.group === group && assignment.pot === pot.letter).length;
        if (count !== 1) errors.push(`le groupe ${group} ne contient pas exactement une équipe du pot ${pot.letter}`);
      });
    });
    pots.forEach((pot) => {
      if (pot.teams.some((name) => assignments.filter((assignment) =>
        assignment.name === name && assignment.pot === pot.letter
      ).length !== 1)) errors.push(`la composition du pot ${pot.letter} n’est pas respectée`);
    });
    const placed = placedNames(groups);
    if (placed.length !== teams.length || new Set(placed).size !== teams.length ||
      teams.some((team) => !placed.includes(team.name))) {
      errors.push("les groupes ne contiennent pas exactement les 16 équipes une seule fois");
    }
    if (assignments.some((assignment) => !groups[assignment.group]?.includes(assignment.name))) {
      errors.push("les équipes affichées ne correspondent pas aux affectations calculées");
    }
    return [...new Set(errors)];
  }

  function validState(value) {
    if (!value || typeof value.competition !== "string" || !hasFixedPots(value.pots) ||
      !value.groups || !Array.isArray(value.assignments)) return false;
    if (!groupNames.every((group) => Array.isArray(value.groups[group]) &&
      value.groups[group].length === 4 &&
      value.groups[group].every((name) => name === null || teamByName.has(name))
    )) return false;
    const placed = placedNames(value.groups);
    if (new Set(placed).size !== placed.length || placed.some((name) => !teamByName.has(name))) return false;
    if (!Number.isInteger(value.nextIndex) || value.nextIndex < 0 || value.nextIndex > teams.length) return false;
    if (!["idle", "ready", "running", "paused", "complete", "error"].includes(value.drawStatus)) return false;
    if (!["controlled", "automatic"].includes(value.drawMode)) return false;
    if (!["idle", "revealing"].includes(value.phase)) return false;
    if (![2500, 4000, 6000, 8000].includes(value.interval)) return false;
    if (typeof value.potReady !== "boolean") return false;
    if (value.assignments.length !== 0 && value.assignments.length !== teams.length) return false;
    if (value.assignments.length) {
      if (value.assignments.some((entry) => !entry || !teamByName.has(entry.name) ||
        !groupNames.includes(entry.group) || teamPot.get(entry.name) !== entry.pot)) return false;
      if (new Set(value.assignments.map((entry) => entry.name)).size !== teams.length) return false;
      if (!teams.every((team) => value.assignments.some((entry) => entry.name === team.name))) return false;
      if (value.assignments.some((entry, index) => entry.pot !== pots[Math.floor(index / 4)]?.letter)) return false;
      if (pots.some((pot) => groupNames.some((group) =>
        value.assignments.filter((entry) => entry.pot === pot.letter && entry.group === group).length !== 1
      ))) return false;
    }
    if (value.nextIndex > value.assignments.length) return false;
    if (value.drawStatus === "complete" && value.nextIndex !== teams.length) return false;
    if (value.phase === "revealing" && (!value.assignments.length || value.nextIndex >= teams.length)) return false;
    const expectedGroups = createEmptyGroups();
    value.assignments.slice(0, value.nextIndex).forEach(({ name, group }) => {
      const emptyIndex = expectedGroups[group].indexOf(null);
      if (emptyIndex !== -1) expectedGroups[group][emptyIndex] = name;
    });
    if (!groupNames.every((group) => expectedGroups[group].every((name, index) => name === value.groups[group][index]))) return false;
    if (value.drawStatus === "complete" && validateFinalDraw(value.assignments, value.groups, value.nextIndex).length) return false;
    return true;
  }

  function setStatus(message) {
    ui.status.textContent = persistenceError
      ? "Sauvegarde impossible — vérifiez l’espace disponible dans le navigateur."
      : message;
  }

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      persistenceError = false;
      return true;
    } catch (error) {
      persistenceError = true;
      console.error("La sauvegarde locale a échoué.", error);
      setStatus("Sauvegarde impossible — vérifiez l’espace disponible dans le navigateur.");
      return false;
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
        pots: potSnapshot(),
        groups: Object.fromEntries(groupNames.map((group) => [group, [...parsed.groups[group]]])),
        assignments: parsed.assignments.map(({ name, group, pot }) => ({ name, group, pot })),
        nextIndex: parsed.nextIndex,
        drawStatus: parsed.drawStatus === "running" || parsed.phase === "revealing" ? "paused" : parsed.drawStatus,
        drawMode: parsed.drawMode,
        phase: parsed.phase,
        currentTeam: teamByName.has(parsed.currentTeam) ? parsed.currentTeam : null,
        potReady: parsed.potReady,
        interval: parsed.interval
      };
      if (parsed.drawStatus === "running" || parsed.phase === "revealing") {
        persist();
        setStatus("Tirage restauré — en pause après le rechargement. Reprenez pour continuer.");
      } else {
        setStatus("Tirage restauré depuis la sauvegarde locale.");
      }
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
      slot.dataset.group = group;
      slot.dataset.position = String(position);
      slot.setAttribute("aria-label", `Groupe ${group}, emplacement ${position}, en attente`);
      slot.innerHTML = `<span class="slot-number">${String(position).padStart(2, "0")}</span><span class="slot-placeholder">EN ATTENTE</span>`;
      slots.append(slot);
    }
    return card;
  }

  function buildGroups() {
    ui.groups.replaceChildren(...groupNames.map(makeGroup));
  }

  function buildPotSummary() {
    ui.potsSummary.replaceChildren(...pots.map((pot) => {
      const card = document.createElement("div");
      card.className = "pot-summary-card";
      card.dataset.pot = pot.letter;
      const title = document.createElement("span");
      title.className = "pot-summary-title";
      title.textContent = `POT ${pot.letter}`;
      const names = document.createElement("span");
      names.className = "pot-summary-names";
      names.textContent = pot.teams.join(" · ");
      card.append(title, names);
      return card;
    }));
  }

  function renderGroups() {
    groupNames.forEach((group) => {
      const card = ui.groups.querySelector(`.group-card[data-group="${group}"]`);
      const slots = [...card.querySelectorAll(".drop-slot")];
      const placed = state.groups[group];
      const count = placed.filter(Boolean).length;
      card.classList.toggle("is-complete", count === 4);
      card.classList.toggle("is-active", state.phase === "revealing" &&
        state.assignments[state.nextIndex]?.group === group);
      card.querySelector(".group-count strong").textContent = String(count);
      slots.forEach((slot, index) => {
        const teamName = placed[index];
        slot.classList.remove("is-filled", "is-empty");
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
          const pot = document.createElement("span");
          pot.className = "pot-badge";
          pot.textContent = `POT ${teamPot.get(team.name)}`;
          slot.append(logoFrame, name, pot);
          slot.classList.add("is-filled");
          slot.setAttribute("aria-label", `${team.name}, pot ${teamPot.get(team.name)}, groupe ${group}, emplacement ${index + 1}`);
          slot.dataset.team = teamName;
        } else {
          const placeholder = document.createElement("span");
          placeholder.className = "slot-placeholder";
          placeholder.textContent = "EN ATTENTE";
          slot.append(placeholder);
          slot.classList.add("is-empty");
          slot.removeAttribute("data-team");
          slot.setAttribute("aria-label", `Groupe ${group}, emplacement ${index + 1}, en attente`);
        }
      });
    });
  }

  function updateProgress() {
    const count = placedNames().length;
    const activeAssignment = state.assignments[state.nextIndex];
    const activePot = activeAssignment?.pot || (state.assignments.length ? "D" : null);
    ui.progress.innerHTML = `${count} <span>/ 16</span>`;
    ui.progressTrack.setAttribute("aria-valuenow", String(count));
    ui.progressFill.style.width = `${(count / teams.length) * 100}%`;
    ui.export.disabled = state.drawStatus !== "complete";
    ui.stage.classList.toggle("is-revealing", state.phase === "revealing");
    ui.stage.classList.toggle("has-result", Boolean(state.currentTeam));
    ui.potTitle.textContent = state.drawStatus === "complete"
      ? "THE GROUPS ARE SET"
      : state.drawStatus === "error" ? "DRAW VALIDATION FAILED"
        : activePot ? `DRAWING POT ${activePot}` : "OFFICIAL GROUP DRAW";
    ui.potsSummary.querySelectorAll(".pot-summary-card").forEach((card) => {
      card.classList.toggle("is-active", card.dataset.pot === activePot);
    });
    ui.revealLogo.replaceChildren();
    const revealedTeam = teamByName.get(state.currentTeam);
    if (revealedTeam) {
      const image = document.createElement("img");
      image.src = revealedTeam.logo;
      image.alt = `Logo ${revealedTeam.name}`;
      image.decoding = "async";
      ui.revealLogo.append(image);
      ui.revealLabel.textContent = state.drawStatus === "complete" ? "TIRAGE TERMINÉ" : "DERNIÈRE ÉQUIPE RÉVÉLÉE";
      ui.revealTeam.textContent = revealedTeam.name;
      const assignment = state.assignments.find((entry) => entry.name === revealedTeam.name);
      ui.revealGroup.textContent = assignment ? `POT ${assignment.pot} · GROUPE ${assignment.group}` : "GROUPE —";
    } else {
      ui.revealLogo.innerHTML = '<span class="reveal-placeholder">?</span>';
      ui.revealLabel.textContent = state.phase === "revealing" ? "RÉVÉLATION EN COURS" : "PROCHAINE RÉVÉLATION";
      ui.revealTeam.textContent = state.phase === "revealing" ? "Qui rejoindra les groupes ?" : "Le tirage vous attend";
      ui.revealGroup.textContent = "GROUPE —";
    }

    ui.start.disabled = state.assignments.length > 0;
    ui.automatic.disabled = ["complete", "error", "running"].includes(state.drawStatus);
    ui.potNext.disabled = state.drawMode !== "controlled" || state.drawStatus !== "ready" ||
      state.nextIndex === 0 || state.nextIndex >= teams.length || state.nextIndex % 4 !== 0 || state.potReady;
    ui.next.disabled = !state.assignments.length || state.drawStatus !== "ready" ||
      state.phase === "revealing" || !state.potReady;
    ui.pause.hidden = state.drawStatus !== "running";
    ui.resume.hidden = state.drawStatus !== "paused";
    ui.interval.disabled = ["complete", "error"].includes(state.drawStatus);
    ui.subtitle.textContent = state.drawStatus === "complete"
      ? "OFFICIAL BDS GROUP DRAW"
      : state.drawStatus === "error"
        ? "Le résultat ne satisfait pas aux règles officielles."
        : state.assignments.length && state.drawMode === "controlled" &&
          state.nextIndex > 0 && state.nextIndex < teams.length && state.nextIndex % 4 === 0 && !state.potReady
          ? `POT ${pots[state.nextIndex / 4].letter} prêt — passez au pot suivant pour continuer.`
      : state.assignments.length
        ? `${state.nextIndex} / 16 équipes placées · ${state.drawMode === "automatic" ? "mode automatique" : "mode contrôlé"}`
        : "Les seize équipes, quatre groupes. Que le tirage commence.";
  }

  function render() {
    renderGroups();
    updateProgress();
    ui.competition.value = state.competition;
    ui.interval.value = String(state.interval);
    ui.selectionHint.textContent = state.drawStatus === "complete"
      ? "THE GROUPS ARE SET — répartition officielle complète."
      : state.drawStatus === "error"
        ? "Validation échouée — les résultats ne sont pas publiés."
        : state.assignments.length && state.drawMode === "controlled" &&
          state.nextIndex > 0 && state.nextIndex < teams.length && state.nextIndex % 4 === 0 && !state.potReady
          ? `Pot ${pots[state.nextIndex / 4].letter} prêt à être tiré.`
      : state.assignments.length
        ? `${teams.length - state.nextIndex} équipe${teams.length - state.nextIndex === 1 ? "" : "s"} restante${teams.length - state.nextIndex === 1 ? "" : "s"} à révéler.`
        : "Les équipes apparaîtront ici au fil du tirage.";
  }

  function shuffle(items) {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }
    return shuffled;
  }

  function createDraw(mode) {
    const assignments = pots.flatMap((pot) => {
      const shuffledTeams = shuffle(pot.teams);
      const shuffledGroups = shuffle(groupNames);
      return shuffledTeams.map((name, index) => ({ name, group: shuffledGroups[index], pot: pot.letter }));
    });
    state = {
      ...state,
      pots: potSnapshot(),
      groups: createEmptyGroups(),
      assignments,
      nextIndex: 0,
      drawStatus: "ready",
      drawMode: mode,
      phase: "idle",
      currentTeam: null,
      potReady: true
    };
    persist();
    render();
  }

  function finishReveal() {
    if (state.phase !== "revealing" || state.drawStatus === "paused") return;
    const assignment = state.assignments[state.nextIndex];
    if (!assignment) {
      state.drawStatus = "paused";
      state.phase = "idle";
      persist();
      render();
      setStatus("Le prochain résultat est introuvable. Le tirage a été mis en pause sans modifier les groupes.");
      return;
    }
    const emptyIndex = state.groups[assignment.group].indexOf(null);
    if (emptyIndex === -1) {
      state.drawStatus = "paused";
      state.phase = "idle";
      persist();
      render();
      setStatus(`Aucune place libre dans le groupe ${assignment.group}. Le tirage a été mis en pause.`);
      return;
    }
    state.groups[assignment.group][emptyIndex] = assignment.name;
    state.currentTeam = assignment.name;
    state.nextIndex += 1;
    state.phase = "idle";
    state.potReady = state.drawMode === "automatic" || state.nextIndex % 4 !== 0 || state.nextIndex === teams.length;
    const validationErrors = state.nextIndex === teams.length ? validateFinalDraw() : [];
    state.drawStatus = validationErrors.length
      ? "error"
      : state.nextIndex === teams.length ? "complete"
        : state.drawMode === "automatic" ? "running" : "ready";
    persist();
    render();
    playRevealSound();
    setStatus(state.drawStatus === "error"
      ? `Validation échouée : ${validationErrors.join(" ; ")}. Le tirage n’est pas publié.`
      : state.drawStatus === "complete"
        ? "THE GROUPS ARE SET — le tirage officiel est terminé."
        : `${assignment.name} (POT ${assignment.pot}) rejoint le groupe ${assignment.group}.`);
    if (state.drawStatus === "running") {
      drawTimer = window.setTimeout(revealNext, state.interval);
    }
  }

  function revealNext() {
    const canReveal = state.drawMode === "automatic"
      ? state.drawStatus === "running"
      : state.drawStatus === "ready";
    if (!state.assignments.length || state.nextIndex >= teams.length ||
      !canReveal || state.phase === "revealing" ||
      (state.drawMode === "controlled" && !state.potReady)) return;
    state.phase = "revealing";
    state.drawStatus = "running";
    state.currentTeam = null;
    persist();
    render();
    drawTimer = window.setTimeout(finishReveal, revealDuration);
  }

  function startControlledDraw() {
    if (state.assignments.length) return;
    createDraw("controlled");
    setStatus("Tirage calculé et sauvegardé — cliquez sur ÉQUIPE SUIVANTE pour révéler le premier résultat.");
  }

  function startAutomaticDraw() {
    if (!state.assignments.length) createDraw("automatic");
    if (["complete", "error"].includes(state.drawStatus)) return;
    state.drawMode = "automatic";
    state.drawStatus = "running";
    state.potReady = true;
    persist();
    render();
    setStatus("Tirage automatique en cours — les résultats sont déjà calculés et sauvegardés.");
    if (state.phase === "revealing") {
      window.clearTimeout(drawTimer);
      drawTimer = window.setTimeout(finishReveal, revealDuration);
    } else {
      revealNext();
    }
  }

  function pauseDraw() {
    if (state.drawStatus !== "running") return;
    window.clearTimeout(drawTimer);
    drawTimer = null;
    state.drawStatus = "paused";
    persist();
    render();
    setStatus("Tirage en pause — la répartition calculée est conservée.");
  }

  function resumeDraw() {
    if (state.drawStatus !== "paused") return;
    state.drawStatus = state.drawMode === "automatic" ? "running" : "ready";
    persist();
    render();
    setStatus("Tirage repris — les résultats déjà calculés restent inchangés.");
    if (state.phase === "revealing") {
      state.drawStatus = "running";
      drawTimer = window.setTimeout(finishReveal, revealDuration);
    } else if (state.drawMode === "automatic") {
      revealNext();
    }
    persist();
    render();
  }

  function advancePot() {
    if (state.drawMode !== "controlled" || state.drawStatus !== "ready" || state.potReady ||
      state.nextIndex === 0 || state.nextIndex >= teams.length || state.nextIndex % 4 !== 0) return;
    state.potReady = true;
    persist();
    render();
    setStatus(`POT ${pots[state.nextIndex / 4].letter} prêt — cliquez sur ÉQUIPE SUIVANTE pour révéler.`);
  }

  function toggleSound() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!soundEnabled && !AudioContextConstructor) {
      setStatus("Les effets sonores ne sont pas pris en charge par ce navigateur.");
      return;
    }
    soundEnabled = !soundEnabled;
    ui.sound.classList.toggle("is-on", soundEnabled);
    ui.sound.setAttribute("aria-pressed", String(soundEnabled));
    ui.sound.textContent = soundEnabled ? "SON : ON" : "SON : OFF";
    if (!soundEnabled) {
      setStatus("Effets sonores désactivés.");
      return;
    }
    try {
      audioContext ||= new AudioContextConstructor();
      audioContext.resume().catch((error) => {
        console.error("La lecture audio n’a pas pu démarrer.", error);
        setStatus("Le son est activé, mais la lecture audio a été bloquée par le navigateur.");
      });
      setStatus("Effets sonores activés.");
    } catch (error) {
      soundEnabled = false;
      ui.sound.classList.remove("is-on");
      ui.sound.setAttribute("aria-pressed", "false");
      ui.sound.textContent = "SON : OFF";
      console.error("L’initialisation audio a échoué.", error);
      setStatus("Les effets sonores n’ont pas pu être activés.");
    }
  }

  function playRevealSound() {
    if (!soundEnabled || !audioContext) return;
    try {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const start = audioContext.currentTime;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(660, start);
      oscillator.frequency.exponentialRampToValueAtTime(440, start + .16);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(.07, start + .025);
      gain.gain.exponentialRampToValueAtTime(.0001, start + .2);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + .21);
    } catch (error) {
      console.error("L’effet sonore de révélation a échoué.", error);
      setStatus("Une révélation a été effectuée, mais son effet sonore a échoué.");
    }
  }

  function startNewDraw() {
    if (!state.assignments.length) {
      setStatus("Aucun tirage à recommencer — commencez une nouvelle cérémonie.");
      return;
    }
    if (!window.confirm("Créer un nouveau tirage aléatoire ? Le résultat et la progression actuels seront supprimés.")) return;
    window.clearTimeout(drawTimer);
    drawTimer = null;
    state = {
      competition: state.competition,
      pots: potSnapshot(),
      groups: createEmptyGroups(),
      assignments: [],
      nextIndex: 0,
      drawStatus: "idle",
      drawMode: "controlled",
      phase: "idle",
      currentTeam: null,
      potReady: true,
      interval: state.interval
    };
    persist();
    render();
    setStatus("Nouveau tirage prêt — choisissez le mode contrôlé ou automatique.");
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
        const potLabelWidth = portrait ? 58 : 70;
        const textWidth = x + cardWidth - rowInset - textX - potLabelWidth;
        context.textAlign = "left";
        context.textBaseline = "middle";
        context.fillStyle = "#f5f7fb";
        context.font = `700 ${fontSize}px Inter, "Segoe UI", Arial, sans-serif`;
        context.letterSpacing = "0px";
        context.fillText(team.name, textX, centerY, Math.max(20, textWidth));
        context.textAlign = "right";
        context.fillStyle = gold;
        context.font = `700 ${portrait ? 11 : 13}px Inter, "Segoe UI", Arial, sans-serif`;
        context.fillText(`POT ${teamPot.get(team.name)}`, x + cardWidth - rowInset - 8, centerY, potLabelWidth);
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
      const validationErrors = validateFinalDraw();
      if (state.drawStatus !== "complete" || validationErrors.length) {
        throw new Error(`Export refusé : tirage non validé${validationErrors.length ? ` (${validationErrors.join(" ; ")})` : ""}.`);
      }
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
      ui.export.disabled = state.drawStatus !== "complete";
    }
  }

  ui.start.addEventListener("click", startControlledDraw);
  ui.automatic.addEventListener("click", startAutomaticDraw);
  ui.potNext.addEventListener("click", advancePot);
  ui.next.addEventListener("click", revealNext);
  ui.pause.addEventListener("click", pauseDraw);
  ui.resume.addEventListener("click", resumeDraw);
  ui.sound.addEventListener("click", toggleSound);
  ui.interval.addEventListener("change", () => {
    state.interval = Number(ui.interval.value);
    persist();
    setStatus(`Intervalle automatique réglé sur ${state.interval / 1000} secondes.`);
  });
  ui.competition.addEventListener("input", () => {
    state.competition = ui.competition.value.slice(0, 48);
    persist();
  });
  ui.fullscreen.addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", updateFullscreenLabel);
  ui.reset.addEventListener("click", startNewDraw);
  ui.export.addEventListener("click", exportImage);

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
    buildPotSummary();
    render();
    validateAssets();
  }

  init();
})();
