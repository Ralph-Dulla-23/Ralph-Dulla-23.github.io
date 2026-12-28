import React, { useEffect, useRef, useState } from 'react';
import emailjs from '@emailjs/browser';
import { useScrollAnimation } from '../hooks/useScrollAnimation';
import { recordClientError } from '../lib/errorTelemetry';

const EMAILJS_TIMEOUT_MS = 15_000;
const SUBMIT_COOLDOWN_MS = 3_000;

const Contact = () => {
    const form = useRef();
    const lastSubmitAtRef = useRef(0);
    const statusTimerRef = useRef(null);
    const [status, setStatus] = useState('');
    const animRef = useScrollAnimation();

    // EMAILJS CONFIGURATION
    const SERVICE_ID = 'service_s78ci6b';
    const TEMPLATE_ID = 'template_srs8y0m';
    const PUBLIC_KEY = 'RGlEFfKwYyqIePQsJ';

    useEffect(() => () => {
        if (statusTimerRef.current) {
            clearTimeout(statusTimerRef.current);
        }
    }, []);

    const scheduleStatusReset = () => {
        if (statusTimerRef.current) {
            clearTimeout(statusTimerRef.current);
        }
        statusTimerRef.current = setTimeout(() => setStatus(''), 5000);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const now = Date.now();
        if (status === 'sending' || now - lastSubmitAtRef.current < SUBMIT_COOLDOWN_MS) {
            return;
        }
        lastSubmitAtRef.current = now;
        setStatus('sending');

        let timeoutId;
        const timeoutPromise = new Promise((_, reject) => {
            timeoutId = setTimeout(() => {
                reject(new Error('Contact request timed out after 15 seconds.'));
            }, EMAILJS_TIMEOUT_MS);
        });

        try {
            await Promise.race([
                emailjs.sendForm(SERVICE_ID, TEMPLATE_ID, form.current, PUBLIC_KEY),
                timeoutPromise,
            ]);
            setStatus('success');
            form.current?.reset();
        } catch (error) {
            recordClientError('contact.emailjs', error);
            setStatus('error');
        } finally {
            clearTimeout(timeoutId);
            scheduleStatusReset();
        }
    };

    const isSending = status === 'sending';

    return (
        <section id="contact" className="scroll-mt-20 py-12 flex flex-col items-center text-center" ref={animRef} data-animate>
            <div className="mb-6">
                <h2 className="text-lg font-display font-semibold text-primary dark:text-gray-100 uppercase tracking-wider mb-2">Get in Touch</h2>
                <p className="text-secondary dark:text-gray-400 text-sm max-w-sm mx-auto">
                    Whatever you need, I'm here.
                </p>
            </div>

            <form ref={form} onSubmit={handleSubmit} className="w-full max-w-sm space-y-3">
                <div className="space-y-1 text-left">
                    <label htmlFor="contact-name" className="sr-only">Name</label>
                    <input
                        id="contact-name"
                        type="text"
                        name="name"
                        required
                        className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-border dark:border-gray-800 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary dark:focus:ring-gray-500/20 dark:focus:border-gray-500 transition-colors placeholder:text-gray-400 dark:placeholder:text-gray-600 dark:text-gray-200"
                        placeholder="Name"
                    />
                </div>

                <div className="space-y-1 text-left">
                    <label htmlFor="contact-email" className="sr-only">Email</label>
                    <input
                        id="contact-email"
                        type="email"
                        name="email"
                        required
                        className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-border dark:border-gray-800 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary dark:focus:ring-gray-500/20 dark:focus:border-gray-500 transition-colors placeholder:text-gray-400 dark:placeholder:text-gray-600 dark:text-gray-200"
                        placeholder="Email"
                    />
                </div>

                <div className="space-y-1 text-left">
                    <label htmlFor="contact-message" className="sr-only">Message</label>
                    <textarea
                        id="contact-message"
                        name="message"
                        rows="3"
                        required
                        className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-border dark:border-gray-800 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary dark:focus:ring-gray-500/20 dark:focus:border-gray-500 transition-colors resize-none placeholder:text-gray-400 dark:placeholder:text-gray-600 dark:text-gray-200"
                        placeholder="Message"
                    ></textarea>
                </div>

                <button
                    type="submit"
                    disabled={isSending}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-primary dark:bg-gray-100 text-white dark:text-gray-900 text-sm font-medium rounded-md hover:bg-black/80 dark:hover:bg-gray-200 transition-colors disabled:opacity-70 disabled:cursor-not-allowed mt-2 cursor-pointer flex items-center justify-center gap-2"
                >
                    {isSending && (
                        <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                    )}
                    {isSending ? 'Sending...' : 'Send Message'}
                </button>

                {status === 'success' && (
                    <p className="text-green-600 dark:text-green-400 text-xs mt-2 animate-fade-in">
                        ✓ Message sent successfully!
                    </p>
                )}
                {status === 'error' && (
                    <p className="text-red-600 dark:text-red-400 text-xs mt-2 animate-fade-in">
                        Failed to send message. Please try again.
                    </p>
                )}
            </form>
        </section>
    );
};

export default Contact;
