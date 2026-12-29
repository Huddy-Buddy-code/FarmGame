import "@fontsource/barlow/400.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/700-italic.css";
import "./ui/style.css";
import { dateText } from "./game/crops/crop";
import { Farm } from "./game/farm";
import { Sound, volumeSliders } from "./sound/sound";
import { Controls } from "./ui/controls";
import { Hud } from "./ui/hud";
import { erase, read, setAside, write, writeNow } from "./ui/store";
import { loadShots } from "./view/photos";
import { Stage } from "./view/stage";
import { refreshRate } from "./view/pace";
import { Speed } from "./ui/speed";

async function start(): Promise<void> {
  // The name painted on the hood needs its font ready before it's drawn.
  const [hz] = await Promise.all([refreshRate(), document.fonts.load("italic 700 78px 'Barlow Condensed'").catch(() => undefined)]);
  const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;
  // Carry on where the last game left off.
  let farm = new Farm(), hello = "", trouble = "";
  const saved = await read().catch(() => { trouble = "This browser won't let the game save here."; return null; });
  if (saved) {
    try { farm.unpack(saved.farm); hello = `Welcome back. It's ${dateText(farm.day)}, year ${farm.year}.`; }
    catch (e) { console.error(e); farm = new Farm(); await setAside(saved); trouble = "Your saved farm is from an older version and couldn't be opened. It's been kept, and this is a new one."; }
  }
  const stage = new Stage(canvas, farm), ctl = new Controls(farm, stage), hud = new Hud(document.querySelector<HTMLElement>("#ui")!, farm, stage, ctl);
  stage.pace.hz = hz;
  const speed = hud.speed = new Speed(farm, stage);
  const sound = new Sound(farm, stage, ctl);
  volumeSliders(document.querySelector<HTMLElement>("#ui [data-r=sound]")!, sound);
  loadShots().catch((e: unknown) => { console.error(e); }); // plain colors stand in until then
  hud.chime = (count, all) => sound.chime(count, all);
  if (import.meta.env.DEV) Object.assign(window, { __farm: { farm, stage, ctl, hud, sound } });

  /** False once this window should leave the saved farm alone. */
  let saving = !(trouble && !saved);
  const save = (how = write): void => {
    if (!saving) return;
    how(farm).then((ours) => {
      if (ours) hud.savedAt = Date.now();
      else { saving = false; hud.toast("This farm is open in another window, which has the newer save. Reload to carry on from there.", "warn"); }
    }, (e: unknown) => { console.error(e); hud.toast("The farm couldn't be saved.", "warn"); });
  };
  hud.save = () => save();
  hud.startOver = () => { saving = false; void erase().then(() => location.reload()); };
  if (hello) hud.toast(hello, "good");
  if (trouble) hud.toast(trouble, "warn");
  setInterval(() => { if (!document.hidden && !farm.passing) save(); }, 30_000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(writeNow); });
  window.addEventListener("pagehide", () => save(writeNow));

  stage.warmUp();
  stage.loadCountry().catch(() => hud.toast("Couldn't load the aerial photos. Playing on plain ground.", "warn"));

  const held = new Set<string>();
  /** `button` is the one held down on the land, or -1. */
  const mouse = { x: 0, y: 0, x0: 0, y0: 0, button: -1, dragged: false, over: false };
  const box = (): [number, number, number, number] => [Math.min(mouse.x, mouse.x0), Math.min(mouse.y, mouse.y0), Math.max(mouse.x, mouse.x0), Math.max(mouse.y, mouse.y0)];

  window.addEventListener("contextmenu", (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); });
  canvas.addEventListener("pointerdown", (e) => {
    (document.activeElement as HTMLElement | null)?.blur();
    hud.closeMenu();
    e.preventDefault();
    if (mouse.button >= 0) return;
    canvas.setPointerCapture(e.pointerId);
    Object.assign(mouse, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, button: e.button, dragged: false });
  });
  // Left drag picks machines; right or middle drag slides the view.
  canvas.addEventListener("pointermove", (e) => {
    const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.over = true;
    if (ctl.placing) ctl.aim(mouse.x, mouse.y);
    if (mouse.button < 0) return;
    if (!mouse.dragged && Math.hypot(mouse.x - mouse.x0, mouse.y - mouse.y0) > 5) mouse.dragged = true;
    if (!mouse.dragged || farm.driver) return;
    if (mouse.button === 0) { if (!ctl.placing && !ctl.choosing) hud.drawBox(box()); } else stage.pan(dx, dy);
  });
  canvas.addEventListener("pointerup", (e) => {
    if (e.button !== mouse.button) return;
    const { button, dragged } = mouse;
    mouse.button = -1;
    hud.drawBox(null);
    if (farm.driver) return;
    if (button === 0 && dragged && !ctl.placing && !ctl.choosing) { const all = stage.inside(...box()); if (all.length || !e.shiftKey) ctl.pick(all, e.shiftKey); }
    else if (button === 0) {
      ctl.aim(e.clientX, e.clientY);
      const t = stage.pick(e.clientX, e.clientY);
      // With a machine picked, a field shows its jobs for it.
      if (t.field && !t.tractor && !t.tool && !t.building && !t.herd && !ctl.placing && ctl.picked.some((q) => !q.truck)) { ctl.choosing = false; if (!hud.openMenu(t, e.clientX, e.clientY)) ctl.click(t, e.shiftKey); }
      else ctl.click(t, e.shiftKey);
    }
    else if (button === 2 && !dragged) {
      // A field offers a menu. Shift skips it, for dropping waypoints quickly.
      const t = stage.pick(e.clientX, e.clientY);
      if (e.shiftKey || !hud.openMenu(t, e.clientX, e.clientY)) ctl.command(t, e.shiftKey);
    }
    hud.refresh();
  });
  canvas.addEventListener("dblclick", (e) => { if (!farm.driver) ctl.visit(stage.pick(e.clientX, e.clientY)); });
  canvas.addEventListener("pointercancel", () => { mouse.button = -1; hud.drawBox(null); });
  canvas.addEventListener("pointerleave", () => { mouse.over = false; });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); hud.closeMenu(); stage.zoomBy(Math.exp(e.deltaY * 0.0011), e.clientX, e.clientY); if (ctl.placing) ctl.aim(mouse.x, mouse.y); }, { passive: false });

  window.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    held.add(e.code);
    if (e.repeat) return;
    if (!e.key.startsWith("Shift") && hud.closeMenu() && e.code === "Escape") return;
    if (e.code === "Escape" && !ctl.placing && !ctl.choosing && !ctl.rushing && hud.closePanels()) return;
    if (e.code === "KeyL") hud.nextLook();
    else if (e.code === "KeyM") hud.toggleMenu();
    else if (e.code === "KeyB") hud.toggleBuild();
    else if (e.code === "KeyK") hud.toggleCrew();
    else if (e.code === "KeyJ") hud.toggleSkip();
    else if (e.code === "KeyV") hud.toggleSky();
    else if (e.code === "KeyY") hud.toggleTest();
    else ctl.key(e.code, e.shiftKey);
    hud.refresh();
  });
  window.addEventListener("keyup", (e) => held.delete(e.code));
  window.addEventListener("blur", () => { held.clear(); mouse.button = -1; hud.closeMenu(); hud.drawBox(null); });
  window.addEventListener("resize", () => stage.resize());

  let last = performance.now(), hover = 0;
  const frame = (now: number): void => {
    // After a stall or a hidden tab, carry on rather than leap ahead.
    const began = performance.now(), gap = now - last, real = Math.min(0.1, Math.max(0, gap / 1000));
    last = now;
    const axis = (plus: string[], minus: string[]): number => Number(plus.some((k) => held.has(k))) - Number(minus.some((k) => held.has(k)));
    const y = axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]), x = axis(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]);
    if (farm.driver) { farm.driver.input.throttle = y; farm.driver.input.steer = x; }
    else if (x || y) { stage.pan(-x * 900 * real, y * 900 * real); if (ctl.placing) ctl.aim(mouse.x, mouse.y); }

    const skipping = farm.passing;
    farm.pass(real);
    if (skipping && !farm.passing) save();
    if (ctl.rushing) ctl.rush(); else farm.update(real * ctl.speed);
    stage.homes = ctl.homes; stage.pickedTool = ctl.tool; stage.structures.peekAll = ctl.placing?.who != null;
    stage.update(ctl.rushing ? 0 : real * ctl.speed, real);
    hud.update(real);
    sound.update(real);

    hover += real;
    if (hover > 0.06) {
      hover = 0;
      const t = mouse.over && mouse.button < 0 && !farm.driver ? stage.pick(mouse.x, mouse.y) : null, hint = t && hud.hint(t);
      hud.tip(hint, mouse.x, mouse.y);
      canvas.style.cursor = ctl.placing ? "grabbing" : ctl.choosing ? "crosshair" : t && (t.tractor || t.tool || t.building) ? "pointer" : "";
    }
    const work = performance.now() - began;
    stage.pace.frame(gap, work);
    speed.update(gap, work);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void start();
