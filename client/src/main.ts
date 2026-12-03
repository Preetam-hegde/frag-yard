import { touchControls } from "./game/touch.ts";
import { TICK_MS } from "../../shared/src/constants.ts";
import { loadMapCatalog } from "../../shared/src/map-catalog.ts";
import { loadMap } from "../../shared/src/map.ts";
import type { GameMap, MapData } from "../../shared/src/map.ts";
import { UI } from "../../shared/src/theme.ts";
import type { Command, GameEvent, MatchState, ModeId, Phase, PlayerState } from "../../shared/src/types.ts";
import { gunOffer } from "../../shared/src/match/pickups.ts";
import { createFxLayer } from "./fx/index.ts";
import type { Announcement } from "./fx/types.ts";
import { GameAudio } from "./game/audio.ts";
import { Camera, VIEW } from "./game/camera.ts";
import { GameInput } from "./game/input.ts";
import { INTERPOLATION_MS, SnapshotBuffer } from "./game/interpolate.ts";
import { startLoop } from "./game/loop.ts";
import { Prediction } from "./game/predict.ts";
import type { Connection } from "./net/connection.ts";
import { LocalConnection } from "./net/local.ts";
import { OnlineConnection } from "./net/online.ts";
import { CharacterArt } from "./render/character.ts";
import { ItemArt } from "./render/items.ts";
import { drawMap } from "./render/map.ts";
import { drawPickups } from "./render/pickups.ts";
import { screenDissolve } from "./screens/transition.ts";
import { drawProjectiles } from "./render/projectiles.ts";
import { chatScreen } from "./screens/chat.ts";
import { byId, setText } from "./screens/dom.ts";
import { guideScreen } from "./screens/guide.ts";
import { home, homeAvatar } from "./screens/home.ts";
import { hud, playerLabel, scanner } from "./screens/hud.ts";
import { lobbyScreen, modeName } from "./screens/lobby.ts";
import { pauseScreen } from "./screens/pause.ts";
import { profileScreen } from "./screens/profile.ts";
import { roomsScreen } from "./screens/rooms.ts";
import { scoreboard, scoreOverlay } from "./screens/scoreboard.ts";
import { loadProfile } from "./store/profile.ts";
import { MatchProgress } from "./store/progress.ts";

const screens = ["home", "profile", "rooms", "guide", "credits", "lobby", "game"] as const;
const style = document.documentElement.style;
for (const [name, value] of Object.entries(UI)) style.setProperty(`--${name}`, value);

const profile = loadProfile();
const audio = new GameAudio(profile);
const guideView = guideScreen();
const canvas = byId<HTMLCanvasElement>("view");
const ctx = canvas.getContext("2d")!;
const gameHud = hud();
const scores = scoreOverlay();
const banner = byId("match-message");
const bannerTitle = byId("phase-title");
const bannerDetail = byId("phase-detail");
const endScores = byId("end-scores");
const boardButton = byId<HTMLButtonElement>("score-button");
const chatButton = byId<HTMLButtonElement>("chat-button");
let activeScreen: (typeof screens)[number] = "home";
let paused = false;
let art: CharacterArt;
let items: ItemArt | undefined;
let maps: Record<string, MapData>;
let gameMaps: Record<string, GameMap>;
let lobby: ReturnType<typeof lobbyScreen>;
let session: Session | undefined;
let renderTime = 0;
let viewPlayer: PlayerState | undefined;
let bots = 5;
/** Set while the session is a room on the server; the match then runs whether or not we look. */
let online: OnlineConnection | undefined;

interface Session {
  connection: Connection;
  camera: Camera;
  buffer: SnapshotBuffer;
  prediction: Prediction;
  progress: MatchProgress;
  current?: MatchState;
  clock: number;
  phaseSince: number;
  phase?: Phase;
  map?: GameMap;
  effects: { event: GameEvent; at: number }[];
  announcements: Announcement[];
}

const fx = createFxLayer({ actor: p => art?.sprite(p, renderTime) ?? null });
const chat = chatScreen(text => session?.connection.sendChat(text));
const profileView = profileScreen(profile, () => { show("home"); byId("edit-profile").focus(); });
const homePilot = homeAvatar(profile);
const menu = home({
  play(pick) {
    void audio.unlock();
    openLobby(pick.mapId, pick.mode);
  },
  edit() { show("profile"); profileView.open(); },
  rooms() { openRooms(); },
});
const roomsView = roomsScreen({
  async create(isPublic) {
    void audio.unlock();
    enterRoom(await OnlineConnection.create({ profile, ...menu.pick, public: isPublic }));
  },
  async join(code) {
    void audio.unlock();
    enterRoom(await OnlineConnection.join(code, { profile }));
  },
  list: () => OnlineConnection.list(),
  back() { show("home"); byId("open-rooms").focus(); },
});

byId("open-guide").onclick = () => { show("guide"); guideView.open(art, items); byId("guide-back").focus(); };
byId("guide-back").onclick = () => { show("home"); byId("open-guide").focus(); };
byId("open-credits").onclick = () => { show("credits"); byId("credits-back").focus(); };
byId("credits-back").onclick = () => { show("home"); byId("open-credits").focus(); };

function openRooms(invite?: string): void {
  const pick = `${maps[menu.pick.mapId]!.name} · ${modeName(menu.pick.mode)}`;
  show("rooms");
  roomsView.open(Object.values(maps), `New rooms start on ${pick}`, invite);
}

function enterRoom(connection: OnlineConnection): void {
  // the player may have walked away while the server was answering
  if (activeScreen !== "rooms") { connection.close(); return; }
  online = connection;
  byId("room-plate").hidden = false;
  setText(byId("room-show"), connection.roomCode);
  setText(byId("copy-link"), "Copy link");
  attach(connection, false);
}

byId("copy-link").onclick = () => {
  if (!online) return;
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set("room", online.roomCode);
  // clipboards need a secure page; on a plain Wi-Fi address the link is shown instead
  void (navigator.clipboard?.writeText(url.href) ?? Promise.reject(new Error("no clipboard")))
    .then(() => setText(byId("copy-link"), "Copied. Go pester."), () => setText(byId("lobby-status"), url.href));
};

function connectionError(message: string): void {
  if (online && !online.connected) {
    input.clear();
    setText(byId("net-text"), message);
    byId("net").hidden = false;
    byId("net-retry").focus();
  } else chat.error(message);
}

byId("net-retry").onclick = () => {
  const room = online;
  if (!room) return;
  const button = byId<HTMLButtonElement>("net-retry");
  button.disabled = true;
  setText(byId("net-text"), "Reconnecting. Hold the cable…");
  room.reconnect()
    .then(() => { byId("net").hidden = true; })
    .catch((error: unknown) => setText(byId("net-text"), error instanceof Error ? error.message : String(error)))
    .finally(() => { button.disabled = false; });
};
byId("net-leave").onclick = () => leave();

const dissolve = screenDissolve();

function show(screen: typeof activeScreen): void {
  if (screen !== activeScreen) dissolve();
  activeScreen = screen;
  for (const name of screens) byId(name).hidden = name !== screen;
  if (screen !== "game") audio.music("menu");
}

const root = document.documentElement;
const touch = touchControls(byId("touch"), () => art);
const portrait = matchMedia("(orientation: portrait)");
let touchMode = false;

function setTouchMode(on: boolean): void {
  if (touchMode === on) return;
  touchMode = on;
  root.classList.toggle("touch", on);
  byId("touch").hidden = !on;
  resize();
}

/** A phone held upright cannot show the arena and both thumbs; the match waits until it is turned. */
const upright = () => touchMode && activeScreen === "game" && portrait.matches;

function resize(): void {
  // phones use every pixel; desktops keep whole-number scaling so the pixel art stays even
  const scale = touchMode ? Math.min(innerWidth / VIEW.width, innerHeight / VIEW.height)
    : Math.max(1, Math.floor(Math.min(root.clientWidth / VIEW.width, (innerHeight - 56) / VIEW.height)));
  style.setProperty("--scale", String(scale));
  style.setProperty("--arena-width", VIEW.width * scale + "px");
  style.setProperty("--arena-height", VIEW.height * scale + "px");
  ctx.imageSmoothingEnabled = false;
}
window.addEventListener("resize", resize);
resize();
function active(): boolean {
  return activeScreen === "game" && session?.phase === "playing" && !paused && !chat.open && !upright();
}

const input = new GameInput(canvas, active, visible => { scores.held = visible; }, touch);
const updatePause = pauseScreen(profile, setPaused, leave, () => audio.refresh());
for (const gesture of ["pointerdown", "keydown"]) window.addEventListener(gesture, () => void audio.unlock(), true);
document.addEventListener("visibilitychange", () => audio.hide(document.hidden));
setTouchMode(matchMedia("(pointer: coarse)").matches || new URLSearchParams(location.search).has("touch"));
window.addEventListener("pointerdown", event => { if (event.pointerType === "touch") setTouchMode(true); }, true);
portrait.addEventListener("change", () => input.clear());
document.addEventListener("visibilitychange", () => { if (document.hidden && active()) setPaused(true); });

function fullScreen(): void {
  // not offered by every browser (iPhone Safari), where the page simply stays as it is
  void root.requestFullscreen?.()
    .then(() => (screen.orientation as ScreenOrientation & { lock?(way: string): Promise<void> }).lock?.("landscape"))
    .catch(() => {});
}
byId("start-btn").addEventListener("click", () => { if (touchMode) fullScreen(); });
byId("fullscreen").hidden = !root.requestFullscreen;
byId("fullscreen").onclick = fullScreen;


function setPaused(value: boolean): void {
  if (value && (activeScreen !== "game" || session?.phase === "ended")) return;
  paused = value;
  input.clear();
  chat.hide();
  scores.held = false;
  updatePause(value);
}

function leaveRoom(): void {
  online = undefined;
  byId("room-plate").hidden = true;
  byId("net").hidden = true;
}

function leave(): void {
  session?.connection.close();
  session = undefined;
  leaveRoom();
  viewPlayer = undefined;
  fx.clear();
  art.clearActors();
  gameHud.reset();
  scores.reset();
  chat.clear();
  setPaused(false);
  show("home");
  byId("offline").focus();
}

function openLobby(mapId: string, mode: ModeId, keepChat = false): void {
  leaveRoom();
  const lag = Math.min(1000, Math.max(0, Number(new URLSearchParams(location.search).get("lag")) || 0));
  attach(new LocalConnection({ mapId, mode, maps, seed: Date.now() }, profile, bots, lag), keepChat);
}

function attach(connection: Connection, keepChat: boolean): void {
  session?.connection.close();
  scores.reset();
  if (!keepChat) chat.clear();
  const current: Session = {
    connection, camera: new Camera(), buffer: new SnapshotBuffer(), prediction: new Prediction(),
    progress: new MatchProgress(profile, connection.playerId, message => current.announcements.push(message)),
    clock: 0, phaseSince: 0, effects: [], announcements: [],
  };
  session = current;
  connection.listen({
    snapshot(state, receivedMs) {
      current.current = state;
      current.buffer.push(state, receivedMs);
      if (current.map?.data.id !== state.mapId) selectMap(current, state.mapId);
      if (current.phase !== state.phase) {
        current.phase = state.phase;
        current.phaseSince = current.clock;
        enterPhase(current, state);
      }
      const own = state.players[connection.playerId];
      if (own && current.map) current.prediction.reconcile(own, current.map);
      if (state.phase === "lobby") lobby(state, connection.playerId);
    },
    events(events) {
      for (const event of events) {
        if (current.phase === "lobby") fx.event(event);
        else {
          const local = connection.playerId;
          const immediate = event.t === "phase" || current.phase !== "playing"
            || ("by" in event && event.by === local) || ("id" in event && event.id === local)
            || ("victim" in event && event.victim === local);
          current.effects.push({ event, at: current.clock + (immediate ? 0 : INTERPOLATION_MS) });
        }
        current.progress.event(event, current.clock);
        if (current.current) gameHud.event(event, current.current, current.clock);
        const point = "at" in event ? event.at : "from" in event ? event.from : undefined;
        const nearby = !point || Math.abs(point.x - current.camera.x - VIEW.width / 2) < VIEW.width * 0.8
          && Math.abs(point.y - current.camera.y - VIEW.height / 2) < VIEW.height * 0.9;
        if (event.t === "phase" || current.phase === "playing" || current.phase === "ended") audio.event(event, connection.playerId, nearby);
      }
    },
    chat: chat.message,
    error: connectionError,
  });
}

function selectMap(current: Session, mapId: string): void {
  const map = gameMaps[mapId];
  current.map = map;
  current.effects.length = 0;
  fx.clear();
  fx.map(map);
}

function enterPhase(current: Session, state: MatchState): void {
  const id = current.connection.playerId;
  input.clear();
  viewPlayer = undefined;
  current.camera = new Camera();
  if (state.phase === "lobby") {
    chat.inLobby();
    show("lobby");
    return;
  }

  byId("arena-name").textContent = `${maps[state.mapId].name} / ${modeName(state.mode)}`;
  boardButton.disabled = state.phase !== "playing";
  chatButton.disabled = state.phase !== "playing";
  byId<HTMLButtonElement>("pause-button").disabled = state.phase === "ended";
  show("game");
  audio.music(state.phase === "ended" ? null : "fight");
  if (state.phase === "countdown") {
    current.prediction = new Prediction();
    current.effects.length = 0;
    fx.clear();
    fx.map(current.map!);
    gameHud.reset();
    scores.reset();
    chat.inGame();
    // the effects layer counts the match in on the canvas
    banner.hidden = true;
    banner.classList.remove("ending");
  } else if (state.phase === "playing") {
    current.prediction = new Prediction();
    banner.hidden = true;
  } else {
    setPaused(false);
    const result = current.progress.complete(state);
    setText(bannerTitle, state.winner === "draw" ? "A draw. Awkward." : result?.won ? "Victory!" : "Well, you tried");
    const winner = state.mode === "tdm" ? (state.winner === "red" ? "Red team" : "Blue team")
      : state.players[state.winner]?.name;
    setText(bannerDetail, [state.winner !== "draw" && winner ? `${winner} wins` : "", result ? `+${result.earned} XP` : ""]
      .filter(Boolean).join(" / "));
    endScores.replaceChildren(scoreboard(state, id));
    // let the victory banner and confetti play before the score card covers them
    banner.classList.add("ending");
    banner.hidden = false;
  }
}

function showChat(): void {
  input.clear();
  scores.held = false;
  chat.show();
}

byId("score-button").onclick = () => { if (!paused) scores.toggle(); };
chatButton.onclick = () => {
  if (paused) return;
  if (chat.open) chat.hide();
  else showChat();
};

window.addEventListener("keydown", event => {
  if (activeScreen !== "game" || event.repeat) return;
  if (event.code === "Escape") {
    event.preventDefault();
    if (chat.open) chat.hide();
    else setPaused(!paused);
  } else if (event.code === "Enter" && active() && !(event.target instanceof HTMLButtonElement)) {
    event.preventDefault();
    showChat();
  }
});

function step(): void {
  const current = session;
  if (!current || !online && (paused || upright())) return;
  current.clock += TICK_MS;
  if (current.phase === "playing" && current.map) {
    const frame = input.frame(viewPlayer ?? current.prediction.player, current.camera, active());
    current.prediction.input(frame, current.map);
    current.connection.sendInput(frame);
  }
  current.connection.tick(current.clock);
}

function draw(time: number, dt: number): void {
  if (activeScreen === "profile" && art) profileView.draw(art, time);
  if (activeScreen === "home" && art) homePilot(art, time);
  const current = session;
  if (activeScreen !== "game" || !current?.current || !current.map) return;
  if (paused && !online) dt = 0;
  const { map, prediction, clock, camera, connection } = current;
  renderTime = clock;
  const local = connection.playerId;
  const latest = current.current;
  const delayed = latest.phase === "playing" ? current.buffer.read(clock) : undefined;
  const scene = delayed?.phase === latest.phase && delayed.mapId === latest.mapId ? delayed : latest;
  viewPlayer = prediction.render(dt) ?? latest.players[local];
  const players = { ...scene.players };
  if (viewPlayer) players[local] = viewPlayer;
  const frame = { ...scene, players };
  if (viewPlayer) camera.follow(viewPlayer, viewPlayer.aim, map, dt);
  const { x, y } = camera.pixel;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(-x, -y);
  drawMap(ctx, map, x, y, scene.tick);
  fx.sync(frame, local);
  current.effects = current.effects.filter(effect => {
    if (effect.at > clock) return true;
    fx.event(effect.event);
    return false;
  });
  for (const announcement of current.announcements.splice(0)) fx.announce(announcement);
  fx.update(dt);
  fx.draw(ctx, "back");
  drawPickups(ctx, scene.pickups, items, renderTime, viewPlayer);
  drawProjectiles(ctx, scene.projectiles, items);
  const visible: PlayerState[] = [];
  for (const player of Object.values(players)) {
    if (!player.alive || fx.hidesPlayer(player.id) || player.x < x - 55 || player.x > x + VIEW.width + 55
      || player.y < y - 55 || player.y > y + VIEW.height + 65) continue;
    art.player(ctx, player, renderTime);
    visible.push(player);
  }
  fx.draw(ctx, "front");
  for (const player of visible) playerLabel(ctx, player, player.id === local);
  ctx.restore();

  if (viewPlayer) scanner(ctx, frame, viewPlayer, x, y);
  fx.draw(ctx, "hud");
  const offer = latest.phase === "playing" && viewPlayer?.alive ? gunOffer(scene.pickups, viewPlayer)?.kind : undefined;
  gameHud.draw(latest, viewPlayer, clock, offer);
  if (touchMode && viewPlayer) touch.update(viewPlayer, offer);
  scores.draw(latest, local);
}

const advanceTime = startLoop(step, draw);
// The browser test runner can step the real fixed-step loop and inspect visible gameplay.
Object.assign(window, {
  advanceTime,
  render_game_to_text: () => {
    const current = session;
    const state = current?.current;
    const { x, y } = current?.camera.pixel ?? { x: 0, y: 0 };
    const inside = (p: { x: number; y: number }) => p.x >= x && p.x <= x + VIEW.width && p.y >= y && p.y <= y + VIEW.height;
    return JSON.stringify({
      coordinates: "world pixels, origin at map top left, x right and y down, pilots at their feet",
      screen: activeScreen, phase: current?.phase, paused, map: state?.mapId, mode: state?.mode,
      tick: state?.tick, timeLeftMs: state?.timeLeftMs, winner: state?.winner, camera: { x, y },
      player: viewPlayer ?? (current && state?.players[current.connection.playerId]),
      players: Object.values(state?.players ?? {}).filter(inside).map(
        ({ id, x, y, alive, team, hp }) => ({ id, x, y, alive, team, hp })),
      pickups: state?.pickups.filter(p => !p.availableInMs && inside(p)),
      projectiles: state?.projectiles.filter(inside), teamScore: state?.teamScore,
    });
  },
});

Promise.all([
  loadMapCatalog(async file => {
    try {
      const response = await fetch(`/maps/${file}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (cause) {
      throw new Error(`Could not read maps/${file}. Run python3 -I tools/build_maps.py.`, { cause });
    }
  }),
  CharacterArt.load(),
  fx.load(),
  ItemArt.load(),
]).then(([arenas, character, , itemArt]) => {
  maps = Object.fromEntries(arenas.map(data => [data.id, data]));
  gameMaps = Object.fromEntries(arenas.map(data => [data.id, loadMap(data)]));
  art = character;
  items = itemArt;
  lobby = lobbyScreen(arenas, (command: Command) => session?.connection.sendCommand(command), count => {
    bots = count;
    const state = session?.current;
    if (state?.phase === "lobby" && !online) openLobby(state.mapId, state.mode, true);
  }, leave);
  menu.ready(arenas);
  const invite = new URLSearchParams(location.search).get("room");
  if (invite) openRooms(invite);
}).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown loading error";
  menu.fail(`Frag Yard failed to load. ${message}`);
});
