import { useEffect } from 'react';
import { DominoCanvas } from './components/scene/DominoCanvas';
import {
  BroadcastHud,
  CommentaryBar,
  ControlDock,
  CourseEditorModal,
  MuralGeneratorModal,
  ResultModal,
  StartOverlay,
} from './components/hud';
import { useBroadcastStore } from './store/useBroadcastStore';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export default function App() {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }

      const state = useBroadcastStore.getState();
      if (state.muralModalOpen || state.editorModalOpen) {
        return;
      }

      switch (event.key) {
        case '1':
          state.setCameraMode('tv');
          break;
        case '2':
          state.setCameraMode('drone');
          break;
        case '3':
          state.setCameraMode('overhead');
          break;
        case '4':
          state.setCameraMode('orbit');
          break;
        case '5':
          state.setCameraMode('fpv');
          break;
        case ' ':
          event.preventDefault();
          if (state.phase === 'ready') {
            state.handlers?.pushFirst(1);
          } else if (state.phase === 'happening_stopped') {
            state.handlers?.rescueHappening();
          } else if (state.phase === 'running') {
            state.setPhase('paused');
          } else if (state.phase === 'paused') {
            state.setPhase('running');
          }
          break;
        case 'r':
        case 'R':
          state.handlers?.resetCourse();
          break;
        case 'h':
        case 'H':
          state.toggleHud();
          break;
        case 'p':
        case 'P':
          state.setPipEnabled(!state.pipEnabled);
          break;
        case 't':
        case 'T':
          state.setTouchTriggerMode(!state.touchTriggerMode);
          break;
        case 'f':
        case 'F':
          state.handlers?.focusFront?.();
          break;
        case 'c':
        case 'C':
          state.handlers?.captureScreenshot?.();
          break;
        case '-':
        case '[':
          state.setPlaybackSpeed(Number((state.playbackSpeed - 0.25).toFixed(2)));
          break;
        case '+':
        case '=':
        case ']':
          state.setPlaybackSpeed(Number((state.playbackSpeed + 0.25).toFixed(2)));
          break;
        case 'ArrowRight': {
          event.preventDefault();
          const currentRatio =
            state.totalCount > 0 ? state.fallenCount / state.totalCount : 0;
          const nextRatio = Math.min(1, currentRatio + 0.05);
          state.handlers?.seekToProgress(nextRatio, {
            pause: state.phase === 'paused',
          });
          break;
        }
        case 'ArrowLeft': {
          event.preventDefault();
          const currentRatio =
            state.totalCount > 0 ? state.fallenCount / state.totalCount : 0;
          const nextRatio = Math.max(0, currentRatio - 0.05);
          state.handlers?.seekToProgress(nextRatio, {
            pause: state.phase === 'paused',
          });
          break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <main className="relative h-full w-full overflow-hidden bg-slate-950">
      <DominoCanvas />
      <BroadcastHud />
      <CommentaryBar />
      <StartOverlay />
      <ControlDock />
      <ResultModal />
      <MuralGeneratorModal />
      <CourseEditorModal />
    </main>
  );
}
