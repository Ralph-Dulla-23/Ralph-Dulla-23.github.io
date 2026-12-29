import React, { createContext, useContext, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import {
    GoogleAuthProvider,
    getRedirectResult,
    linkWithPopup,
    onAuthStateChanged,
    signInWithCredential,
    signInWithEmailAndPassword,
    signInWithPopup,
    signInWithRedirect,
    signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { OWNER_UID, isOwner } from '../lib/config';
import { clearSessionFeeds } from '../hooks/sessionFeed';
import { clearBookmoryHistoryFeeds } from '../hooks/useBookmoryHistory';
import { clearPrivateMediaSubscriptions, clearPrivateLocalStorage } from '../lib/db';
import { flushPublishedItemRefreshes, startPublishedItemAutoRefresh } from '../services/publishedItemSync';

const AuthContext = createContext({
    user: null,
    loading: true,
    isOwner: false,
    ownerUid: '',
    hasGoogleLinked: false,
    login: async () => {},
    loginWithGoogle: async () => {},
    linkGoogleAccount: async () => {},
    logout: async () => {},
});

function clearPrivateOwnerState() {
    clearSessionFeeds(); // Remove private in-memory session snapshots on sign-out.
    clearBookmoryHistoryFeeds();
    clearPrivateMediaSubscriptions();
    clearPrivateLocalStorage();
    void import('../components/diary/ReadingGoals')
        .then((m) => m.clearReadingGoalsCache?.())
        .catch(() => {});
}

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(Boolean(auth));

    useEffect(() => {
        if (!auth) return;

        const stopRefresh = startPublishedItemAutoRefresh();
        void getRedirectResult(auth)
            .then(async (cred) => {
                if (cred?.user && !isOwner(cred.user)) {
                    await firebaseSignOut(auth);
                    clearPrivateOwnerState();
                    setUser(null);
                }
            })
            .catch(() => {});

        const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
            if (currentUser && isOwner(currentUser)) void flushPublishedItemRefreshes();
            if (!currentUser || !isOwner(currentUser)) {
                clearPrivateOwnerState();
            }
            setUser(currentUser ?? null);
            setLoading(false);
        });

        return () => { unsubscribe(); stopRefresh(); };
    }, []);


    const login = async (email, password) => {
        if (!auth) {
            throw new Error('Firebase Auth is not initialized. Please check your .env configuration.');
        }
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (cred?.user) {
            setUser(cred.user);
        }
        return cred;
    };

    const loginWithGoogle = async () => {
        if (!auth) {
            throw new Error('Firebase Auth is not initialized. Please check your .env configuration.');
        }
        const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
        let cred = null;

        if (isNative) {
            const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
            const result = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
            const idToken = result?.credential?.idToken;
            if (!idToken) {
                const err = new Error('Google sign-in did not return an ID token.');
                err.code = 'auth/missing-id-token';
                throw err;
            }
            const googleCred = GoogleAuthProvider.credential(idToken);
            cred = await signInWithCredential(auth, googleCred);
        } else {
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({ prompt: 'select_account' });
            try {
                cred = await signInWithPopup(auth, provider);
            } catch (err) {
                if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/operation-not-supported-in-this-environment') {
                    await signInWithRedirect(auth, provider);
                    return null;
                }
                throw err;
            }
        }

        if (cred?.user && !isOwner(cred.user)) {
            await firebaseSignOut(auth);
            clearPrivateOwnerState();
            setUser(null);
            const notOwnerErr = new Error('This Google account is not linked to the diary owner account.');
            notOwnerErr.code = 'auth/not-owner';
            throw notOwnerErr;
        }
        if (cred?.user) {
            setUser(cred.user);
        }
        return cred;
    };

    const linkGoogleAccount = async () => {
        if (!auth?.currentUser) {
            throw new Error('Sign in first to link Google Sign-In.');
        }
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const cred = await linkWithPopup(auth.currentUser, provider);
        if (cred?.user) {
            setUser({ ...cred.user });
        }
        return cred;
    };

    const logout = async () => {
        if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
            try {
                const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
                await FirebaseAuthentication.signOut();
            } catch {
                // Ignore native sign-out errors when clearing Firebase JS session
            }
        }
        if (auth) await firebaseSignOut(auth);
        clearPrivateOwnerState();
        setUser(null);
    };

    const hasGoogleLinked = Boolean(
        user?.providerData?.some((entry) => entry?.providerId === 'google.com'),
    );

    const value = {
        user,
        loading,
        isOwner: Boolean(user && isOwner(user)),
        ownerUid: OWNER_UID,
        hasGoogleLinked,
        login,
        loginWithGoogle,
        linkGoogleAccount,
        logout,
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

AuthProvider.propTypes = {
    children: PropTypes.node.isRequired,
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
export default AuthContext;

