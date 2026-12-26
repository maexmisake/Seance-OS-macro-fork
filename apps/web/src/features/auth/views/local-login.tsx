import { fireAndForget } from '@core/util/fireAndForget';
import { createResource, createSignal, Match, Show, Switch } from 'solid-js';
import { AuthButton, FormError, FormInput } from '../components/form-fields';
import { useAuthContext } from '../context/auth-context';

export function LocalLogin() {
  const auth = useAuthContext();
  const [mode, { mutate, refetch }] = createResource(auth.localLoginMode);
  const [username, setUsername] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [confirm, setConfirm] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string>();
  const creating = () => mode() === 'setup';

  async function submit() {
    const action = mode();
    if (!action || action === 'unavailable' || busy()) return;
    const name = username().trim();
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(name)) {
      setError(
        'Use 1–32 letters, numbers, underscores or hyphens for your username.'
      );
      return;
    }
    if (action === 'setup') {
      const size = Array.from(password()).length;
      if (size < 12 || size > 128 || !password().trim()) {
        setError('Choose a password with 12–128 characters.');
        return;
      }
      if (password() !== confirm()) {
        setError('The passwords do not match.');
        return;
      }
    }
    setBusy(true);
    setError(undefined);
    try {
      const result = await auth.localLogin(action, name, password());
      setPassword('');
      setConfirm('');
      if (result.t === 'already-configured') {
        mutate('password');
        setError('The owner account already exists. Sign in to continue.');
      } else if (result.t === 'failed') {
        setError(result.message);
        if (action === 'setup') await refetch();
      } else {
        await auth.completeLogin();
      }
    } catch {
      setError('Could not open the workspace. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Switch fallback={<p role="status">Checking account…</p>}>
      <Match when={mode() === 'unavailable'}>
        <FormError message="Could not reach the sign-in service." />
        <AuthButton onClick={() => refetch()} disabled={mode.loading}>
          Try again
        </AuthButton>
      </Match>
      <Match when={mode()}>
        <form
          class="ph-no-capture flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            fireAndForget(submit(), 'auth');
          }}
        >
          <Show when={creating()}>
            <p class="text-sm text-ink-muted">
              Create the owner account for this workspace.
            </p>
          </Show>
          <label for="username" class="text-sm">
            Username
          </label>
          <FormInput id="username" value={username()} onInput={setUsername} />
          <label for="password" class="text-sm">
            Password
          </label>
          <FormInput
            id="password"
            type="password"
            autocomplete={creating() ? 'new-password' : 'current-password'}
            autoFocus={false}
            value={password()}
            onInput={setPassword}
          />
          <Show when={creating()}>
            <p class="text-xs text-ink-muted">
              Use 12–128 characters. There is no email reset.
            </p>
            <label for="confirm-password" class="text-sm">
              Confirm password
            </label>
            <FormInput
              id="confirm-password"
              type="password"
              autocomplete="new-password"
              autoFocus={false}
              value={confirm()}
              onInput={setConfirm}
            />
          </Show>
          <FormError message={error()} />
          <AuthButton type="submit" disabled={busy()}>
            {creating() ? 'Create account' : 'Sign in'}
          </AuthButton>
        </form>
      </Match>
    </Switch>
  );
}
