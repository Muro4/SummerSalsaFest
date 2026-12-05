// The Navbar's Firebase calls, loaded lazily as one module so the SDK can still be tree-shaken.
export { auth, db } from "./firebase";
export { onAuthStateChanged, signOut } from "firebase/auth";
export { collection, doc, getDoc, onSnapshot, query, updateDoc, where } from "firebase/firestore";
