import { onAuthStateChanged, sendEmailVerification } from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchCreatorById, syncUserAccount } from '../lib/catalogService.js';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  auth,
  logOut,
  signInWithEmailPassword,
  signInWithGoogle,
  signUpWithEmailPassword,
} from '../lib/firebase.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [creatorProfile, setCreatorProfile] = useState(null);

  const hydrateUser = useCallback(async (user) => {
    if (!user) {
      setUserProfile(null);
      setCreatorProfile(null);
      return;
    }

    const synced = await syncUserAccount({
      uid: user.uid,
      email: user.email ?? '',
      fullName: user.displayName ?? '',
      emailVerified: user.emailVerified,
    });
    setUserProfile(synced);

    const creator = await fetchCreatorById(user.uid);
    setCreatorProfile(creator);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      try {
        await hydrateUser(user);
      } catch (error) {
        console.error('Failed to hydrate user session:', error);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [hydrateUser]);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      const refreshed = auth.currentUser;
      setFirebaseUser(refreshed);
      await hydrateUser(refreshed);
    }
  }, [hydrateUser]);

  const loginWithGoogle = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const loginWithEmail = useCallback(async (email, password) => {
    await signInWithEmailPassword(email, password);
  }, []);

  const registerWithEmail = useCallback(async (fullName, email, password) => {
    await signUpWithEmailPassword(fullName, email, password);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await logOut();
  }, []);

  const isAdmin = Boolean(
    firebaseUser?.emailVerified &&
      (userProfile?.role === 'ADMIN' ||
        firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()),
  );

  const emailNeedsVerification = Boolean(firebaseUser && !firebaseUser.emailVerified);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userProfile,
        creatorProfile,
        isAdmin,
        emailNeedsVerification,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        resendVerificationEmail,
        signOutUser,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
