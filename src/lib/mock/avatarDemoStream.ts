import type { AvatarUpdate } from "../../domain/avatar/updates";
import { scenes, completionFixtures } from "./avatarFixtures";

export const demoScenes = { ...scenes, completeResponse: completionFixtures.complete,
  undoResponse: completionFixtures.undo };

export function createDemoStream() {
  type Listener = (value: AvatarUpdate) => void;
  const listeners = new Set<Listener>();
  let current: AvatarUpdate = demoScenes.initial;
  return {
    subscribe(listener: Listener) {
      listeners.add(listener);
      listener({ growth: current.growth, events: [] });
      return () => { listeners.delete(listener); };
    },
    play(name: keyof typeof demoScenes) {
      current = demoScenes[name];
      listeners.forEach(listener => listener(current));
    },
  };
}
