import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from '../App.jsx';

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const script = () => document.querySelector(`script[src="${SCRIPT}"]`);

let sent; // what was sent to the two pages' routes
let answer; // what those routes answer
let widgets; // the options of every check that was shown
let removed;

const turnstile = {
  render: (element, options) => widgets.push(options) - 1,
  remove: (id) => void removed.push(id),
};
const pass = (token) => act(async () => widgets.at(-1).callback(token));

function show(path, siteKey = 'site-key') {
  vi.stubGlobal('fetch', async (url, options = {}) => {
    if (url === '/api/bot-check') return json(200, { siteKey });
    if (url === '/api/auth/me') return json(401, { error: 'Not logged in' });
    sent.push(JSON.parse(options.body));
    return answer;
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function send() {
  await userEvent.type(await screen.findByLabelText('Email'), 'sam@example.com');
  await userEvent.click(screen.getByRole('button', { name: 'Send me a link' }));
}

beforeEach(() => {
  sent = [];
  widgets = [];
  removed = [];
  answer = json(202, { message: 'Check your email' });
  vi.stubGlobal('turnstile', turnstile);
});
afterEach(() => {
  vi.unstubAllGlobals();
  script()?.remove();
});

describe.each(['/signup', '/forgot-password'])('the bot check at %s', (path) => {
  it('sends the token along with the email', async () => {
    show(path);
    await waitFor(() => expect(widgets).toHaveLength(1));
    expect(widgets[0].sitekey).toBe('site-key');
    await pass('token-1');
    await send();
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(sent).toEqual([{ email: 'sam@example.com', botToken: 'token-1' }]);
  });

  it('asks to wait while the check is still running, or has run out', async () => {
    show(path);
    await waitFor(() => expect(widgets).toHaveLength(1));
    await send();
    expect(screen.getByRole('alert')).toHaveTextContent("Still checking that you're a person. Try again in a moment.");

    await pass('token-1');
    act(() => widgets[0]['expired-callback']());
    await userEvent.click(screen.getByRole('button', { name: 'Send me a link' }));
    expect(sent).toEqual([]);
  });

  it('starts a new check after an error, because a token works only once', async () => {
    answer = json(400, { error: 'not a person' });
    show(path);
    await waitFor(() => expect(widgets).toHaveLength(1));
    await pass('token-1');
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent('not a person');
    expect(widgets).toHaveLength(2);
    expect(removed).toEqual([0]);

    await pass('token-2');
    await userEvent.click(screen.getByRole('button', { name: 'Send me a link' }));
    expect(sent.map(({ botToken }) => botToken)).toEqual(['token-1', 'token-2']);
  });

  it('is not there when the server has none', async () => {
    show(path, null);
    await send();
    expect(widgets).toEqual([]);
    expect(sent).toEqual([{ email: 'sam@example.com' }]);
  });
});

describe('the bot check', () => {
  it('has a new token ready for sending the link again', async () => {
    show('/signup');
    await waitFor(() => expect(widgets).toHaveLength(1));
    await pass('token-1');
    await send();
    const again = await screen.findByRole('button', { name: 'Send it again' });
    await pass('token-2');
    await userEvent.click(again);
    expect(await screen.findByText('Sent again.')).toBeInTheDocument();
    expect(sent.map(({ botToken }) => botToken)).toEqual(['token-1', 'token-2']);
  });

  it.each([
    [350, 'flexible'],
    [240, 'compact'],
  ])('fits a space of %i pixels', async (width, size) => {
    const space = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width);
    show('/signup');
    await waitFor(() => expect(widgets).toHaveLength(1));
    expect(widgets[0].size).toBe(size);
    space.mockRestore();
  });

  it('says what to do when it fails', async () => {
    show('/signup');
    await waitFor(() => expect(widgets).toHaveLength(1));
    act(() => void widgets[0]['error-callback']('300010'));
    expect(screen.getByText(/couldn't load/)).toBeInTheDocument();
  });

  it('loads the script from Cloudflare, and says so when something blocks it', async () => {
    vi.stubGlobal('turnstile', undefined);
    show('/signup');
    await waitFor(() => expect(script()).not.toBeNull());
    expect(widgets).toEqual([]);
    fireEvent.error(script());
    expect(await screen.findByText(/couldn't load/)).toBeInTheDocument();
    expect(script()).toBeNull(); // so that the next try loads it again
  });

  it('starts once the script has loaded', async () => {
    vi.stubGlobal('turnstile', undefined);
    show('/signup');
    await waitFor(() => expect(script()).not.toBeNull());
    vi.stubGlobal('turnstile', turnstile);
    fireEvent.load(script());
    await waitFor(() => expect(widgets).toHaveLength(1));
  });
});
