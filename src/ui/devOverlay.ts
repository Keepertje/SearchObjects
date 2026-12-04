import type {
  DevMode,
  DevOverlayState,
  DevSelection,
} from "../engine/devOverlay.ts";
import type { ShadowPreset } from "../engine/sceneSchema.ts";

export interface DevOverlayUi {
  sync(): void;
  destroy(): void;
}

const SHADOW_PRESETS: readonly ShadowPreset[] = [
  "none",
  "subtle",
  "soft",
  "grounded",
];

const NORMAL_NUDGE_STEP = 0.005;
const FINE_NUDGE_STEP = 0.001;
const NORMAL_SCALE_UP = 1.05;
const NORMAL_SCALE_DOWN = 0.95;
const FINE_SCALE_UP = 1.01;
const FINE_SCALE_DOWN = 0.99;

function encodeSelectionValue(selection: DevSelection): string {
  if (!selection) return "";
  return `${selection.kind}:${selection.id}`;
}

function decodeSelectionValue(value: string): DevSelection {
  if (!value) return null;
  if (value.startsWith("target:")) {
    return { kind: "target", id: value.slice("target:".length) };
  }
  if (value.startsWith("cutout:")) {
    return { kind: "cutout", id: value.slice("cutout:".length) };
  }
  return null;
}

function formatCoord(value: number): string {
  return value.toFixed(4);
}

function makeButton(
  label: string,
  title: string,
  className = "dev-btn",
): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = className;
  btn.textContent = label;
  btn.title = title;
  return btn;
}

function isEditableElementFocused(): boolean {
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function mountDevOverlayUi(
  mode: DevMode,
  state: DevOverlayState,
  mountTarget: HTMLElement = document.body,
): DevOverlayUi {
  if (!mode.debug && !mode.edit) {
    return {
      sync() {},
      destroy() {},
    };
  }

  // Non-edit ?debug=1 mode: tiny non-intrusive badge in top-left corner
  if (!mode.edit) {
    const badge = document.createElement("div");
    badge.className = "dev-debug-badge";
    badge.textContent = "DEBUG";
    mountTarget.appendChild(badge);
    return {
      sync() {},
      destroy() {
        badge.remove();
      },
    };
  }

  // ?edit=1 mode: compact floating panel
  const panel = document.createElement("aside");
  panel.className = "dev-edit-panel";
  panel.setAttribute("aria-label", "Scene layout editor");

  // Prevent pointer/wheel events on the panel from panning/zooming the canvas
  const stopPropagation = (event: Event): void => {
    event.stopPropagation();
  };
  panel.addEventListener("pointerdown", stopPropagation);
  panel.addEventListener("pointerup", stopPropagation);
  panel.addEventListener("wheel", stopPropagation);

  const header = document.createElement("div");
  header.className = "dev-edit-header";
  const badge = document.createElement("span");
  badge.className = "dev-edit-pill";
  badge.textContent = "EDIT";
  const hintText = document.createElement("span");
  hintText.className = "dev-edit-hint";
  hintText.textContent = "Arrows: nudge (Shift: fine)";
  header.append(badge, hintText);
  panel.appendChild(header);

  // Target & Cutout selector dropdown
  const selectorRow = document.createElement("div");
  selectorRow.className = "dev-edit-row";
  const itemSelect = document.createElement("select");
  itemSelect.className = "dev-select";
  itemSelect.setAttribute("aria-label", "Select Target or Cutout");

  const emptyOption = document.createElement("option");
  emptyOption.value = "";
  emptyOption.textContent = "— Tap Scene or pick item —";
  itemSelect.appendChild(emptyOption);

  const scene = state.getScene();
  const targetGroup = document.createElement("optgroup");
  targetGroup.label = "Targets";
  for (const target of scene.targets) {
    const opt = document.createElement("option");
    opt.value = `target:${target.id}`;
    opt.textContent = `${target.id} (${target.label})`;
    targetGroup.appendChild(opt);
  }
  itemSelect.appendChild(targetGroup);

  if (scene.cutouts.length > 0) {
    const cutoutGroup = document.createElement("optgroup");
    cutoutGroup.label = "Cutouts";
    for (const cutout of scene.cutouts) {
      const opt = document.createElement("option");
      opt.value = `cutout:${cutout.id}`;
      opt.textContent = `${cutout.id} (${cutout.label})`;
      cutoutGroup.appendChild(opt);
    }
    itemSelect.appendChild(cutoutGroup);
  }

  itemSelect.addEventListener("change", () => {
    state.select(decodeSelectionValue(itemSelect.value));
    sync();
  });
  selectorRow.appendChild(itemSelect);
  panel.appendChild(selectorRow);

  // Live numeric readout
  const readout = document.createElement("pre");
  readout.className = "dev-readout";
  panel.appendChild(readout);

  // Nudge controls
  const nudgeRow = document.createElement("div");
  nudgeRow.className = "dev-edit-row dev-edit-controls";
  const nudgeLabel = document.createElement("span");
  nudgeLabel.className = "dev-control-label";
  nudgeLabel.textContent = "Pos";

  const leftBtn = makeButton("←", "Nudge left (Shift for fine)");
  const upBtn = makeButton("↑", "Nudge up (Shift for fine)");
  const downBtn = makeButton("↓", "Nudge down (Shift for fine)");
  const rightBtn = makeButton("→", "Nudge right (Shift for fine)");

  leftBtn.addEventListener("click", (e) => {
    const step = e.shiftKey ? FINE_NUDGE_STEP : NORMAL_NUDGE_STEP;
    state.nudge(-step, 0);
    sync();
  });
  rightBtn.addEventListener("click", (e) => {
    const step = e.shiftKey ? FINE_NUDGE_STEP : NORMAL_NUDGE_STEP;
    state.nudge(step, 0);
    sync();
  });
  upBtn.addEventListener("click", (e) => {
    const step = e.shiftKey ? FINE_NUDGE_STEP : NORMAL_NUDGE_STEP;
    state.nudge(0, -step);
    sync();
  });
  downBtn.addEventListener("click", (e) => {
    const step = e.shiftKey ? FINE_NUDGE_STEP : NORMAL_NUDGE_STEP;
    state.nudge(0, step);
    sync();
  });

  nudgeRow.append(nudgeLabel, leftBtn, upBtn, downBtn, rightBtn);
  panel.appendChild(nudgeRow);

  // Size, Rotation, zIndex controls
  const sizeRow = document.createElement("div");
  sizeRow.className = "dev-edit-row dev-edit-controls";
  const sizeLabel = document.createElement("span");
  sizeLabel.className = "dev-control-label";
  sizeLabel.textContent = "Size";
  const sizeDownBtn = makeButton("−", "Shrink proportionally");
  const sizeUpBtn = makeButton("+", "Grow proportionally");
  const zLabel = document.createElement("span");
  zLabel.className = "dev-control-label";
  zLabel.textContent = "Z";
  const zDownBtn = makeButton("-1", "Decrease zIndex");
  const zUpBtn = makeButton("+1", "Increase zIndex");

  sizeDownBtn.addEventListener("click", (e) => {
    state.scale(e.shiftKey ? FINE_SCALE_DOWN : NORMAL_SCALE_DOWN);
    sync();
  });
  sizeUpBtn.addEventListener("click", (e) => {
    state.scale(e.shiftKey ? FINE_SCALE_UP : NORMAL_SCALE_UP);
    sync();
  });
  zDownBtn.addEventListener("click", () => {
    state.adjustZIndex(-1);
    sync();
  });
  zUpBtn.addEventListener("click", () => {
    state.adjustZIndex(1);
    sync();
  });

  sizeRow.append(sizeLabel, sizeDownBtn, sizeUpBtn, zLabel, zDownBtn, zUpBtn);
  panel.appendChild(sizeRow);

  // Rotation + Shadow preset (Targets only)
  const targetRow = document.createElement("div");
  targetRow.className = "dev-edit-row dev-edit-controls";
  const rotLabel = document.createElement("span");
  rotLabel.className = "dev-control-label";
  rotLabel.textContent = "Rot";
  const rotDownBtn = makeButton("-5", "Rotate -5 degrees");
  const rotUpBtn = makeButton("+5", "Rotate +5 degrees");

  const shadowSelect = document.createElement("select");
  shadowSelect.className = "dev-select dev-select-compact";
  shadowSelect.setAttribute("aria-label", "Shadow preset");
  for (const preset of SHADOW_PRESETS) {
    const opt = document.createElement("option");
    opt.value = preset;
    opt.textContent = preset;
    shadowSelect.appendChild(opt);
  }

  rotDownBtn.addEventListener("click", () => {
    state.adjustRotation(-5);
    sync();
  });
  rotUpBtn.addEventListener("click", () => {
    state.adjustRotation(5);
    sync();
  });
  shadowSelect.addEventListener("change", () => {
    state.setShadowPreset(shadowSelect.value as ShadowPreset);
    sync();
  });

  targetRow.append(rotLabel, rotDownBtn, rotUpBtn, shadowSelect);
  panel.appendChild(targetRow);

  // Export actions: Copy JSON + Download JSON
  const exportRow = document.createElement("div");
  exportRow.className = "dev-edit-row dev-edit-actions";
  const copyBtn = makeButton("Copy JSON", "Copy updated scene.json to clipboard", "dev-btn dev-btn-primary");
  const downloadBtn = makeButton("Download JSON", "Download updated scene.json", "dev-btn");
  exportRow.append(copyBtn, downloadBtn);
  panel.appendChild(exportRow);

  const statusLine = document.createElement("div");
  statusLine.className = "dev-status";
  panel.appendChild(statusLine);

  let statusTimer: number | null = null;
  function showStatus(message: string): void {
    statusLine.textContent = message;
    if (statusTimer !== null) {
      window.clearTimeout(statusTimer);
    }
    statusTimer = window.setTimeout(() => {
      statusLine.textContent = "";
      statusTimer = null;
    }, 2200);
  }

  copyBtn.addEventListener("click", () => {
    try {
      const json = state.exportSceneJson();
      const clipboard =
        typeof navigator !== "undefined" ? navigator.clipboard : undefined;
      if (clipboard && typeof clipboard.writeText === "function") {
        void clipboard
          .writeText(json)
          .then(() => showStatus("Copied scene.json"))
          .catch(() => showStatus("Clipboard write blocked"));
      } else {
        showStatus("Clipboard API unavailable");
      }
    } catch (error) {
      showStatus(error instanceof Error ? error.message : "Export failed");
    }
  });

  downloadBtn.addEventListener("click", () => {
    try {
      const json = state.exportSceneJson();
      if (
        typeof Blob === "undefined" ||
        typeof URL === "undefined" ||
        typeof URL.createObjectURL !== "function"
      ) {
        showStatus("Download unavailable");
        return;
      }
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "scene.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(url);
      }
      showStatus("Downloaded scene.json");
    } catch (error) {
      showStatus(error instanceof Error ? error.message : "Export failed");
    }
  });

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (isEditableElementFocused()) return;
    if (!state.getSelection()) return;

    const step = event.shiftKey ? FINE_NUDGE_STEP : NORMAL_NUDGE_STEP;
    let handled = false;
    switch (event.key) {
      case "ArrowLeft":
        handled = state.nudge(-step, 0);
        break;
      case "ArrowRight":
        handled = state.nudge(step, 0);
        break;
      case "ArrowUp":
        handled = state.nudge(0, -step);
        break;
      case "ArrowDown":
        handled = state.nudge(0, step);
        break;
    }

    if (handled) {
      event.preventDefault();
      sync();
    }
  };

  window.addEventListener("keydown", handleKeyDown);
  mountTarget.appendChild(panel);

  const itemControls = [
    leftBtn,
    upBtn,
    downBtn,
    rightBtn,
    sizeDownBtn,
    sizeUpBtn,
    zDownBtn,
    zUpBtn,
  ];

  function sync(): void {
    const selection = state.getSelection();
    itemSelect.value = encodeSelectionValue(selection);
    const selected = state.getSelectedItem();

    const hasSelection = selected !== null;
    const isTarget = selected?.kind === "target";

    for (const btn of itemControls) {
      btn.disabled = !hasSelection;
    }
    rotDownBtn.disabled = !isTarget;
    rotUpBtn.disabled = !isTarget;
    shadowSelect.disabled = !isTarget;

    if (!selected) {
      readout.textContent = "No Target or Cutout selected";
      return;
    }

    if (selected.kind === "target") {
      const t = selected.item;
      shadowSelect.value = t.shadowPreset;
      readout.textContent =
        `x: ${formatCoord(t.x)}  y: ${formatCoord(t.y)}\n` +
        `w: ${formatCoord(t.width)}  h: ${formatCoord(t.height)}\n` +
        `rot: ${t.rotation}°  z: ${t.zIndex}  sh: ${t.shadowPreset}`;
    } else {
      const c = selected.item;
      readout.textContent =
        `x: ${formatCoord(c.x)}  y: ${formatCoord(c.y)}\n` +
        `w: ${formatCoord(c.width)}  h: ${formatCoord(c.height)}\n` +
        `rot: n/a  z: ${c.zIndex}  sh: n/a`;
    }
  }

  sync();

  return {
    sync,
    destroy() {
      window.removeEventListener("keydown", handleKeyDown);
      if (statusTimer !== null) {
        window.clearTimeout(statusTimer);
      }
      panel.remove();
    },
  };
}
