import { saveProfile } from "../store/profile.ts";
import type { StoredProfile } from "../store/profile.ts";
import { byId } from "./dom.ts";

export function pauseScreen(profile: StoredProfile, set: (paused: boolean) => void, leave: () => void, changed: () => void) {
  const overlay = byId("pause");
  const toggle = byId<HTMLButtonElement>("pause-button");
  const resume = byId<HTMLButtonElement>("resume");
  const volume = byId<HTMLInputElement>("volume");
  const music = byId<HTMLInputElement>("music-volume");
  const mute = byId<HTMLInputElement>("mute");
  const home = byId<HTMLButtonElement>("sound-toggle");
  const save = () => {
    mute.checked = profile.muted;
    home.textContent = profile.muted ? "Sound: off" : "Sound: on";
    saveProfile(profile);
    changed();
  };
  volume.value = String(Math.round(profile.volume * 100));
  music.value = String(Math.round(profile.music * 100));
  volume.oninput = () => { profile.volume = Number(volume.value) / 100; save(); };
  music.oninput = () => { profile.music = Number(music.value) / 100; save(); };
  mute.onchange = () => { profile.muted = mute.checked; save(); };
  home.onclick = () => { profile.muted = !profile.muted; save(); };
  save();
  toggle.onclick = () => set(overlay.hidden);
  resume.onclick = () => set(false);
  byId("leave").onclick = leave;
  return (paused: boolean) => {
    overlay.hidden = !paused;
    if (paused) resume.focus();
    else if (overlay.contains(document.activeElement)) toggle.focus();
  };
}
