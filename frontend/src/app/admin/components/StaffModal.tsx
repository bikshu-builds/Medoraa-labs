"use client";
import React, { useState, useEffect } from "react";
import { X, User, Phone, Mail, CheckCircle2, Loader2, KeyRound } from "lucide-react";
import { Staff } from "../types";
import { cn } from "@/lib/utils";

interface StaffModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (staffData: any) => Promise<void>;
    staff?: Staff | null;
}

const AVAILABLE_ROLES = [
    { id: "admin", label: "Admin", desc: "Full access across all lab systems & settings", badge: "bg-purple-50 text-purple-700 border-purple-200" },
    { id: "registration", label: "Registration Desk", desc: "Patient intake, test ordering & billing", badge: "bg-cyan-50 text-cyan-700 border-cyan-200" },
    { id: "examiner", label: "Examiner", desc: "Input observations & auto formula calculations", badge: "bg-indigo-50 text-indigo-700 border-indigo-200" },
    { id: "authorization", label: "Authorization", desc: "Verify test results & official sign-offs", badge: "bg-amber-50 text-amber-700 border-amber-200" },
    { id: "inventory", label: "Inventory", desc: "Stock management, containers & reagents", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    { id: "finance", label: "Finance", desc: "Financial metrics & doctor referral ledger", badge: "bg-blue-50 text-blue-700 border-blue-200" },
];

const StaffModal: React.FC<StaffModalProps> = ({ isOpen, onClose, onSave, staff }) => {
    const [formData, setFormData] = useState({
        name: "",
        email: "",
        mobileNumber: "",
        password: "",
        role: "registration",
        roles: ["registration"] as string[],
        status: "active"
    });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (staff) {
            const initialRoles = Array.isArray(staff.roles) && staff.roles.length > 0
                ? staff.roles
                : [staff.role || "registration"];
            setFormData({
                name: staff.name || "",
                email: staff.email || "",
                mobileNumber: staff.mobileNumber || "",
                password: "", // blank password for editing
                role: initialRoles[0] || "registration",
                roles: initialRoles,
                status: staff.status || "active"
            });
        } else {
            setFormData({
                name: "",
                email: "",
                mobileNumber: "",
                password: "",
                role: "registration",
                roles: ["registration"],
                status: "active"
            });
        }
        setError("");
    }, [staff, isOpen]);

    const handleRoleToggle = (roleId: string) => {
        setFormData(prev => {
            const currentRoles = [...prev.roles];
            let newRoles: string[] = [];

            if (currentRoles.includes(roleId)) {
                // Remove if more than one role is selected
                newRoles = currentRoles.filter(r => r !== roleId);
                if (newRoles.length === 0) {
                    newRoles = [roleId]; // Keep at least one role
                }
            } else {
                newRoles = [...currentRoles, roleId];
            }

            return {
                ...prev,
                roles: newRoles,
                role: newRoles[0] || "registration"
            };
        });
    };

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        setError("");
        try {
            // Validate password for new user
            if (!staff && !formData.password) {
                setError("Password is required for new staff accounts");
                setIsSubmitting(false);
                return;
            }

            if (formData.mobileNumber && formData.mobileNumber.replace(/\D/g, "").length !== 10) {
                setError("Mobile number must be exactly 10 digits");
                setIsSubmitting(false);
                return;
            }

            const payload: any = { ...formData };
            // If editing and password is empty, don't submit password
            if (staff && !formData.password) {
                delete payload.password;
            }

            await onSave(payload);
            onClose();
        } catch (err: any) {
            setError(err.message || "Failed to save staff details");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
            <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick={onClose} />
            
            <div className="relative bg-white w-full max-w-lg rounded-xl shadow-2xl overflow-hidden font-sans border border-slate-200">
                {/* Header */}
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                    <div>
                        <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                            {staff ? "Update Staff Details" : "Register New Staff Member"}
                        </h2>
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                            {staff ? `Ref ID: ${staff._id.slice(-6).toUpperCase()}` : "Create new staff profile"}
                        </p>
                    </div>
                    <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Form */}
                <form id="staff-modal-form" onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 text-red-600 rounded text-xs font-semibold">
                            {error}
                        </div>
                    )}

                    <div className="space-y-4">
                        {/* Name */}
                        <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Full Name (*)</label>
                            <div className="relative">
                                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input 
                                    type="text" 
                                    placeholder="Jane Doe" 
                                    required
                                    value={formData.name}
                                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none transition-all text-slate-800"
                                />
                            </div>
                        </div>

                        {/* Email */}
                        <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Email Address (*)</label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input 
                                    type="email" 
                                    placeholder="jane.doe@medoraa.com" 
                                    required
                                    value={formData.email}
                                    onChange={(e) => setFormData({...formData, email: e.target.value})}
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none transition-all text-slate-800"
                                />
                            </div>
                        </div>

                        {/* Mobile Number */}
                        <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Mobile Number</label>
                            <div className="relative">
                                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input 
                                    type="tel" 
                                    placeholder="+91 98765 43210" 
                                    value={formData.mobileNumber}
                                    onChange={(e) => setFormData({...formData, mobileNumber: e.target.value.replace(/\D/g, "").slice(0, 10)})}
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none transition-all text-slate-800"
                                />
                            </div>
                        </div>

                        {/* Password */}
                        <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                                {staff ? "New Password (leave blank to keep current)" : "Password (*)"}
                            </label>
                            <div className="relative">
                                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input 
                                    type="password" 
                                    placeholder="••••••••" 
                                    required={!staff}
                                    value={formData.password}
                                    onChange={(e) => setFormData({...formData, password: e.target.value})}
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none transition-all text-slate-800"
                                />
                            </div>
                        </div>

                        {/* Assigned Roles (Multi-Role Support) */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                                    Assigned Roles & Dashboards (*)
                                </label>
                                <span className="text-[10px] font-semibold text-slate-400">
                                    {formData.roles.length} selected
                                </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1 border border-slate-200 rounded-lg bg-slate-50/50">
                                {AVAILABLE_ROLES.map((r) => {
                                    const isChecked = formData.roles.includes(r.id);
                                    return (
                                        <button
                                            key={r.id}
                                            type="button"
                                            onClick={() => handleRoleToggle(r.id)}
                                            className={cn(
                                                "flex items-start gap-2.5 p-2 rounded-md border text-left transition-all cursor-pointer",
                                                isChecked
                                                    ? "bg-white border-blue-500 shadow-xs ring-1 ring-blue-500/30"
                                                    : "bg-white/80 border-slate-200 hover:bg-slate-100/70"
                                            )}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isChecked}
                                                onChange={() => {}} // controlled by button onClick
                                                className="mt-0.5 w-3.5 h-3.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 pointer-events-none"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="text-xs font-bold text-slate-800 leading-tight">
                                                    {r.label}
                                                </div>
                                                <div className="text-[10px] text-slate-400 leading-snug truncate">
                                                    {r.desc}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Status */}
                        <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Account Status (*)</label>
                            <select 
                                value={formData.status}
                                onChange={(e) => setFormData({...formData, status: e.target.value})}
                                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded text-sm font-bold text-slate-700 outline-none focus:ring-1 focus:ring-blue-500 appearance-none"
                            >
                                <option value="active">Active</option>
                                <option value="inactive">Inactive</option>
                            </select>
                        </div>
                    </div>
                </form>

                {/* Footer Actions */}
                <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-3">
                    <button 
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 transition-all uppercase tracking-widest"
                    >
                        Cancel
                    </button>
                    <button 
                        type="submit"
                        form="staff-modal-form"
                        disabled={isSubmitting}
                        className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded text-xs transition-all active:scale-95 disabled:opacity-50 shadow-lg shadow-blue-600/20"
                    >
                        {isSubmitting ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <CheckCircle2 className="w-4 h-4" />
                        )}
                        {staff ? "Update Staff" : "Register Staff"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default StaffModal;
