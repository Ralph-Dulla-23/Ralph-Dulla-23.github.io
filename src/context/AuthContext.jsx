import React, { createContext, useContext, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import {
    onAuthStateChanged,
    signInWithEmailAndPassword,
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
    login: async () => {},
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

    const logout = async () => {
        if (auth) await firebaseSignOut(auth);
        clearPrivateOwnerState();
        setUser(null);
    };

    const value = {
        user,
        loading,
        isOwner: Boolean(user && isOwner(user)),
        ownerUid: OWNER_UID,
        login,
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

