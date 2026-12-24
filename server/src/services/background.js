// Work that goes on after a request was answered, such as sending an email.
const running = new Set();

export function inBackground(job) {
  const work = job()
    .catch((err) => console.error('Could not send an email:', err.message))
    .finally(() => running.delete(work));
  running.add(work);
}

// Lets that work finish before the server stops, but not for longer than `limitMs`.
export async function jobsDone(limitMs) {
  let timer;
  const limit = new Promise((resolve) => {
    timer = setTimeout(resolve, limitMs);
  });
  await Promise.race([Promise.all(running), limit]);
  clearTimeout(timer);
}
