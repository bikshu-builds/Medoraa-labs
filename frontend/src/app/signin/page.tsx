"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import {
    Phone,
    Lock,
    ArrowRight,
    ArrowLeft,
    ShieldCheck,
    Activity,
    Mail,
    Loader2,
    Users,
    UserCog,
    User
} from "lucide-react";
import { getApiUrl } from "@/lib/api";

type Role = "admin";

export default function UnifiedSignIn() {
    const [role, setRole] = useState<Role>("admin");
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    useEffect(() => {
        if (typeof window !== "undefined") {
            const params = new URLSearchParams(window.location.search);
            if (params.get("reason") === "session_expired") {
                setNotice("Your session has expired after 7 days. Please sign in again.");
            }
        }
    }, []);

    // Form States
    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError("");

        try {
            // Adjust endpoint based on role
            const endpoint = `/api/${role}/login`;
            const payload = { email: identifier, password };

            const res = await fetch(getApiUrl(endpoint), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();

            if (data.success) {
                localStorage.setItem(`${role}Token`, data.token);
                if (data.admin) {
                    localStorage.setItem("adminUser", JSON.stringify(data.admin));
                    const userRoles: string[] = Array.isArray(data.admin.roles) && data.admin.roles.length > 0
                        ? data.admin.roles
                        : [data.admin.role || "admin"];

                    if (!userRoles.includes("admin")) {
                        if (userRoles.includes("registration")) {
                            window.location.href = "/registration";
                            return;
                        } else if (userRoles.includes("examiner")) {
                            window.location.href = "/examiner";
                            return;
                        } else if (userRoles.includes("authorization")) {
                            window.location.href = "/authorization";
                            return;
                        } else if (userRoles.includes("inventory")) {
                            window.location.href = "/admin/inventory";
                            return;
                        } else if (userRoles.includes("finance")) {
                            window.location.href = "/admin/finance";
                            return;
                        }
                    }
                }
                window.location.href = `/${role}/dashboard`;
            } else {
                setError(data.message || "Invalid credentials");
            }
        } catch (err) {
            setError("Connection failed. Please try again.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="h-screen flex flex-col md:flex-row bg-[#F8FAFC] overflow-hidden">
            {/* Branding Side */}
            <div
                className="hidden md:flex flex-col justify-between w-1/2 bg-[#015971] p-16 text-white relative overflow-hidden h-full"
                style={{ backgroundImage: `url("https://www.transparenttextures.com/patterns/arabesque.png")` }}
            >
                <div className="absolute top-0 right-0 w-96 h-96 bg-white/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl" />
                <div className="absolute bottom-0 left-0 w-64 h-64 bg-cyan-400/20 rounded-full translate-y-1/2 -translate-x-1/2 blur-3xl" />

                <div className="relative z-10">
                    <Link href="/" className="flex items-center gap-3 mb-16 hover:opacity-90 transition-opacity w-fit group">
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden shadow-xl ring-1 ring-white/20 shrink-0">
                            <Image
                                src="/logo.jpeg"
                                alt="Medoraa Labs Logo"
                                fill
                                sizes="48px"
                                className="object-cover"
                                priority
                            />
                        </div>
                        <span className="text-2xl font-black tracking-tight group-hover:text-cyan-200 transition-colors">Medoraa Labs</span>
                    </Link>

                    <h1 className="text-5xl font-black leading-tight mb-6">
                        Your Health,<br />
                        <span className="text-cyan-200">Our Priority.</span>
                    </h1>
                    <p className="text-xl text-cyan-100 max-w-md font-medium leading-relaxed">
                        Access world-class diagnostics, track your reports, and book home collections with ease.
                    </p>
                </div>

                <div className="relative z-10 flex items-center gap-8 text-cyan-200">
                    <div className="flex flex-col">
                        <span className="text-3xl font-black text-white">50k+</span>
                        <span className="text-xs font-bold uppercase tracking-widest">Happy Patients</span>
                    </div>
                    <div className="w-px h-10 bg-cyan-400/30" />
                    <div className="flex flex-col">
                        <span className="text-3xl font-black text-white">200+</span>
                        <span className="text-xs font-bold uppercase tracking-widest">Diagnostic Tests</span>
                    </div>
                </div>
            </div>

            {/* Login Form Side */}
            <div className="flex-1 flex items-start justify-center p-4 sm:p-8 overflow-y-auto h-full">
                <div className="w-full max-w-md space-y-6 py-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-slate-400 hover:text-[#015971] transition-colors mb-2">
                        <ArrowLeft className="w-4 h-4" /> Back to Home
                    </Link>
                    <div className="text-center md:text-left mb-2">
                        <div className="md:hidden flex justify-center mb-6">
                            <Link href="/" className="flex items-center gap-3">
                                <div className="relative w-12 h-12 rounded-2xl overflow-hidden shadow-xl shadow-[#015971]/20 ring-1 ring-black/5 shrink-0">
                                    <Image
                                        src="/logo.jpeg"
                                        alt="Medoraa Labs Logo"
                                        fill
                                        sizes="48px"
                                        className="object-cover"
                                        priority
                                    />
                                </div>
                                <span className="text-2xl font-black tracking-tight text-[#015971]">Medoraa Labs</span>
                            </Link>
                        </div>
                        <h2 className="text-3xl font-black text-slate-900 tracking-tight">Welcome Back</h2>
                        <p className="text-slate-500 font-bold mt-2">Sign in to your account</p>
                    </div>

                    <div className="bg-white p-8 rounded-[2.5rem] shadow-xl shadow-slate-200/60 border border-slate-100 relative overflow-hidden">

                        {notice && (
                            <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-3 text-amber-700 text-xs font-bold animate-in fade-in duration-300">
                                <ShieldCheck className="w-4 h-4 shrink-0 text-amber-600" />
                                {notice}
                            </div>
                        )}
                        {error && (
                            <div className="mb-6 p-4 bg-rose-50 border border-rose-100 rounded-2xl flex items-center gap-3 text-rose-600 text-xs font-bold animate-in shake duration-300">
                                <Lock className="w-4 h-4" />
                                {error}
                            </div>
                        )}

                        {/* Login Form */}
                        <form onSubmit={handleLogin} className="space-y-6">
                            <div className="space-y-2">
                                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-4">
                                    Email
                                </label>
                                <div className="relative group">
                                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#015971] transition-colors" />
                                    <input
                                        type="email"
                                        placeholder="name@example.com"
                                        value={identifier}
                                        onChange={(e) => setIdentifier(e.target.value)}
                                        className="w-full pl-12 pr-6 py-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[#015971]/20 outline-none transition-all"
                                        required
                                    />
                                </div>
                            </div>

                            <div className="space-y-2 animate-in slide-in-from-top-2 duration-300">
                                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-4">Password</label>
                                <div className="relative group">
                                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#015971] transition-colors" />
                                    <input
                                        type="password"
                                        placeholder="••••••••"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        className="w-full pl-12 pr-6 py-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[#015971]/20 outline-none transition-all"
                                        required
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={isLoading}
                                className="w-full bg-[#015971] hover:bg-[#01475a] text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl shadow-[#015971]/20 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <>Sign In <ArrowRight className="w-4 h-4" /></>}
                            </button>
                        </form>
                    </div>

                    <div className="text-center h-10">
                        <p className="text-slate-400 font-medium text-xs animate-in fade-in duration-300">
                            Admin portal is restricted. Contact IT for access.
                        </p>
                    </div>

                    <div className="pt-4 border-t border-slate-200 flex items-center justify-center gap-6 opacity-40 grayscale group hover:grayscale-0 hover:opacity-100 transition-all duration-700">
                        <div className="flex items-center gap-2 text-slate-600 font-black text-[10px] uppercase tracking-widest">
                            <ShieldCheck className="w-4 h-4" />
                            Secure End-to-End
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
