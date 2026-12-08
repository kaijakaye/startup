import React, { useEffect, useState } from 'react';
import { progressPercent, shelfType } from '../bookshelf/bookshelfData';
import {
  listBooksForUser,
  listFriends,
  listIncomingFriendRequests,
  respondToFriendRequest,
  sendFriendRequest,
} from '../socialData';
import './bookbuzz.css';

const ACTIVITY_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function StickFigure({ color }) {
  return (
    <div className={`stick-figure stick-figure--${color}`} aria-hidden="true">
      <div className="figure-head" />
      <div className="figure-neck" />
      <div className="figure-arm figure-arm--left" />
      <div className="figure-arm figure-arm--right" />
      <div className="figure-torso" />
      <div className="figure-leg figure-leg--left" />
      <div className="figure-leg figure-leg--right" />
    </div>
  );
}

export function BookBuzz({ userName }) {
  const [friendName, setFriendName] = useState('');
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState([]);
  const [activity, setActivity] = useState([]);
  const [message, setMessage] = useState('');
  const [socketStatus, setSocketStatus] = useState('Connecting…');

  async function refresh() {
    if (!userName) return;

    const [nextFriends, nextRequests] = await Promise.all([
      listFriends(),
      listIncomingFriendRequests(),
    ]);

    const feeds = await Promise.all(nextFriends.map(async friend => {
      const books = await listBooksForUser(friend.username);

      return books
        .filter(book => {
          const updatedAt = Date.parse(book.updatedAt);
          const recentlyUpdated = Number.isFinite(updatedAt)
            && Date.now() - updatedAt <= ACTIVITY_MAX_AGE_MS;
          return recentlyUpdated && ['reading', 'finished'].includes(shelfType(book.shelf));
        })
        .map(book => ({
          friend,
          book,
          shelf: shelfType(book.shelf),
        }));
    }));

    setFriends(nextFriends);
    setRequests(nextRequests);
    setActivity(feeds.flat());
  }

  useEffect(() => {
    let active = true;
    if (!userName) {
      setSocketStatus('Sign in to connect');
      return undefined;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
    socket.addEventListener('open', () => {
      if (active) setSocketStatus('Connected');
    });
    socket.addEventListener('close', () => {
      if (active) setSocketStatus('Disconnected');
    });
    socket.addEventListener('error', () => {
      if (active) setSocketStatus('Connection error');
    });

    async function load() {
      await refresh();
      if (!active) return;
    }

    socket.addEventListener('message', (event) => {
      try {
        const update = JSON.parse(event.data);
        if (update.type === 'friend-activity-updated') load();
      } catch (error) {
        console.error('Could not read live activity update.', error);
      }
    });

    load();
    window.addEventListener('shelflife:social-changed', load);
    window.addEventListener('shelflife:books-changed', load);
    window.addEventListener('storage', load);

    return () => {
      active = false;
      socket.close();
      window.removeEventListener('shelflife:social-changed', load);
      window.removeEventListener('shelflife:books-changed', load);
      window.removeEventListener('storage', load);
    };
  }, [userName]);

  async function handleSendRequest(event) {
    event.preventDefault();
    try {
      await sendFriendRequest(userName, friendName);
      setMessage(`Friend request sent to ${friendName.trim()}.`);
      setFriendName('');
      await refresh();
    } catch (error) {
      setMessage(error.message || 'Could not send the friend request.');
    }
  }

  async function handleRequestResponse(requestId, accepted) {
    try{
      await respondToFriendRequest(requestId, userName, accepted);
      await refresh();
    } catch (error) {
      setMessage(error.message || 'Could not respond to the friend request.');
    }
  }

  return (
    <main>
      <h2>Book Buzz</h2>
      <p>See what your friends are reading.</p>
      <p role="status">Live updates: {socketStatus}</p>

      <section className="column">
        <h3>Add a friend</h3>
        <form onSubmit={handleSendRequest}>
          <label htmlFor="friend-username">Friend’s username:</label>
          <input
            id="friend-username"
            value={friendName}
            onChange={event => setFriendName(event.target.value)}
            required
          />
          <button className="btn btn-success" type="submit">Send request</button>
        </form>
        {message && <p role="status">{message}</p>}
      </section>

      {requests.length > 0 && (
        <section>
          <h3>Friend requests</h3>
          {requests.map(request => (
            <article className="column" key={request.id}>
              <p>{request.username} wants to be your friend.</p>
              <button
                className="btn btn-success"
                onClick={() => handleRequestResponse(request.id, true)}
              >
                Accept
              </button>
              {' '}
              <button
                className="btn btn-secondary"
                onClick={() => handleRequestResponse(request.id, false)}
              >
                Decline
              </button>
            </article>
          ))}
        </section>
      )}

      <section className="bookbuzz-activity">
        <h2>Friends Activity</h2>
        {friends.length === 0 && <p>You haven’t added any friends yet.</p>}
        {friends.length > 0 && activity.length === 0 && (
          <p>Your friends haven’t updated any current or finished books in the last 30 days.</p>
        )}

        <div className="columns">
          {activity.map((item, index) => {
            const { friend, book, shelf } = item;
            const color = ['green', 'pink', 'blue', 'purple'][index % 4];

            return (
              <article className="column" key={`${friend.id}-${book.id}`}>
                <h3>{friend.username}</h3>
                <p>
                  {shelf === 'reading' ? 'Reading' : 'Finished'}: <i>{book.title}</i>
                </p>
                {shelf === 'reading' && (
                  <p>{progressPercent(book)}% complete</p>
                )}
                {book.rating != null && <p>Rating: {book.rating}/5</p>}
                <StickFigure color={color} />
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}

/*export function BookBuzz() {
  return (
    <main>
      <h2>Friends</h2>
        <p>See what your friends are reading and what they think about it</p>
        <div className="columns">
            <div className="column">
                <h3>Kaija Sorensen</h3>
                <p>Finished: <i>East of Eden</i></p>
                <p>Rating: 4/5</p>
                <div className="stick-figure stick-figure--green" aria-hidden="true">
                  <div className="figure-head"></div>
                  <div className="figure-neck"></div>
                  <div className="figure-arm figure-arm--left"></div>
                  <div className="figure-arm figure-arm--right"></div>
                  <div className="figure-torso"></div>
                  <div className="figure-leg figure-leg--left"></div>
                  <div className="figure-leg figure-leg--right"></div>
                </div>
            </div>

            <div className="column">
                <h3>Abby Gugler</h3>
                <p>Finished: <i>The Great Gatsby</i></p>
                <p>Rating: 5/5</p>
                <div className="stick-figure stick-figure--pink" aria-hidden="true">
                  <div className="figure-head"></div>
                  <div className="figure-neck"></div>
                  <div className="figure-arm figure-arm--left"></div>
                  <div className="figure-arm figure-arm--right"></div>
                  <div className="figure-torso"></div>
                  <div className="figure-leg figure-leg--left"></div>
                  <div className="figure-leg figure-leg--right"></div>
                </div>
            </div>

            <div className="column">
                <h3>Cora Atkinson</h3>
                <p>Finished: <i>Pride and Prejudice</i></p>
                <p>Rating: 4.5/5</p>
                <div className="stick-figure stick-figure--blue" aria-hidden="true">
                  <div className="figure-head"></div>
                  <div className="figure-neck"></div>
                  <div className="figure-arm figure-arm--left"></div>
                  <div className="figure-arm figure-arm--right"></div>
                  <div className="figure-torso"></div>
                  <div className="figure-leg figure-leg--left"></div>
                  <div className="figure-leg figure-leg--right"></div>
                </div>
            </div>
        </div>
    </main>
  );
}*/
