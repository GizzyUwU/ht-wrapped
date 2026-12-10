import { Show } from 'solid-js';
import { Landing } from './landing';
import { WrappedView } from './wrapped';

export default function App() {
  const isWrapped = window.location.pathname.replace(/\/+$/, '') === '/wrapped';
  return (
    <Show when={isWrapped} fallback={<Landing />}>
      <WrappedView />
    </Show>
  );
}
