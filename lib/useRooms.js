"use client";
import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";

// enabled: false for promoters without accommodation access. The rules deny them room reads,
// so nothing is subscribed and the hook reports no rooms rather than an error.
export default function useRooms(enabled = true) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setError(false);
    if (!enabled) { setRooms([]); setLoading(false); return undefined; }
    setLoading(true);
    return onSnapshot(collection(db, "rooms"), snapshot => {
      setRooms(snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id })));
      setLoading(false);
    }, () => { setError(true); setLoading(false); });
  }, [revision, enabled]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return { rooms, loading, error, now, retry: () => setRevision(value => value + 1) };
}
