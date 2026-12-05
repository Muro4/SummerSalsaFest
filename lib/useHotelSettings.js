"use client";
import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";

const DOCUMENTS = [["financials", "hotel_financials"], ["deposits", "hotel_deposits"]];

// Live admin-only hotel settings: rates, adjustments, ambassador prices and deposits.
export default function useHotelSettings() {
  const [values, setValues] = useState({ financials: {}, deposits: {} });
  const [loaded, setLoaded] = useState({});
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    setLoaded({});
    setError(false);
    const unsubscribers = DOCUMENTS.map(([key, id]) => onSnapshot(doc(db, "settings", id), snapshot => {
      setValues(previous => ({ ...previous, [key]: snapshot.data() || {} }));
      setLoaded(previous => ({ ...previous, [key]: true }));
    }, () => setError(true)));
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  }, [revision]);

  return { ...values, ready: DOCUMENTS.every(([key]) => loaded[key]) && !error, error, retry: () => setRevision(value => value + 1) };
}
