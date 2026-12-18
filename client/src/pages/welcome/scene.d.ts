export interface WorkspaceScene {
  resize: () => void
  focus: (tool: string | null) => void
  pause: (paused: boolean) => void
  dispose: () => void
}

export function mountScene(canvas: HTMLCanvasElement, ready: () => void): WorkspaceScene | null
