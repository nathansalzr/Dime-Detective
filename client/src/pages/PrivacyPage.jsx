import { useEffect, useRef, useState } from 'react';
import { Link, useNavigationType } from 'react-router';
import { api } from '../api/client.js';

// Open to everyone. Keep it in step with what the server really stores and sends.
export default function PrivacyPage() {
  const [contact, setContact] = useState(null);
  const headingRef = useRef(null);
  const navigationType = useNavigationType();

  // The links to this page are at the bottom of others. Back and Forward keep their place.
  useEffect(() => {
    if (navigationType === 'POP') return;
    document.documentElement.scrollTop = 0;
    headingRef.current.focus({ preventScroll: true });
  }, [navigationType]);

  useEffect(() => {
    api
      .get('/contact')
      .then((data) => setContact(data.email))
      .catch(() => {}); // the page still says to write to whoever runs the site
  }, []);

  return (
    <div className="stage">
      <div className="app">
        <main className="app-main page">
          <h1 tabIndex={-1} ref={headingRef}>
            Privacy
          </h1>
          <p className="muted">What Dime Detective knows about you, who else handles it, and how to have it deleted.</p>

          <section className="card">
            <h2>What is stored</h2>
            <ul>
              <li>Your name and email address, encrypted.</li>
              <li>Your password as a one-way hash. Nobody can read the password itself.</li>
              <li>
                What you enter: transactions, budgets, goals and bills. These are not encrypted by the app, because it works out your totals from
                them.
              </li>
              <li>The theme you pick, and what you answer in Case Files.</li>
              <li>A record of each browser you are logged in on, for up to 30 days.</li>
              <li>For up to a day: links we email you, and counts of wrong passwords and emails sent.</li>
              <li>Your internet address, in memory only and for up to an hour, to limit repeated attempts.</li>
            </ul>
            <p>The only cookie we set keeps you logged in. There are no ads and no trackers, and your data is not sold.</p>
          </section>

          <section className="card">
            <h2>Who else handles it</h2>
            <ul>
              <li>Railway runs the app, so everything you send passes through it. It can also see your internet address.</li>
              <li>MongoDB Atlas stores the database.</li>
              <li>Resend sends our emails, so it sees your address and the emails.</li>
              <li>
                Cloudflare checks that a person, not a bot, is signing up or asking for a new password. On those two pages it sees your internet
                address and technical details about your browser, but not what you type.
              </li>
              <li>
                Have I Been Pwned checks whether a new password is in a known leak. It gets five characters of a hash, never the password or who
                you are.
              </li>
            </ul>
            <p>Case Files is worked out inside the app. No AI service sees your data.</p>
          </section>

          <section className="card">
            <h2>Deleting your data</h2>
            <p>
              You can delete your account in Settings. That removes the account and everything in it right away. Copies can stay in our backups for up to
              about 8 days, then they are gone too.
            </p>
          </section>

          <section className="card">
            <h2>Questions</h2>
            <p>{contact ? <a href={`mailto:${contact}`}>{contact}</a> : 'Ask the person who runs this site.'}</p>
          </section>

          <p>
            <Link to="/">Back to the app</Link>
          </p>
        </main>
      </div>
    </div>
  );
}
