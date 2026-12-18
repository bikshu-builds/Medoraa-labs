const Admin = require("../models/Admin");
const Doctor = require("../models/Doctor");
const Hospital = require("../models/Hospital");
const DoctorPayment = require("../models/DoctorPayment");
const jwt = require("jsonwebtoken");
const { sendLoginNotification } = require("../config/mailer");

// @desc    Admin Login
// @route   POST /api/admin/login
exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;
        const admin = await Admin.findOne({ email });

        if (!admin || !(await admin.comparePassword(password))) {
            return res.status(401).json({ success: false, message: "Invalid email or password" });
        }

        const userRoles = Array.isArray(admin.roles) && admin.roles.length > 0
            ? admin.roles
            : [admin.role || "admin"];
        const primaryRole = userRoles[0] || admin.role || "admin";

        const token = jwt.sign(
            { id: admin._id, role: primaryRole, roles: userRoles },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        // Fire-and-forget the email notification to avoid blocking the HTTP response
        sendLoginNotification(admin);

        res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            admin: {
                id: admin._id,
                name: admin.name,
                email: admin.email,
                role: primaryRole,
                roles: userRoles
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Get Dashboard Data
// @route   GET /api/admin/dashboard
exports.getDashboardData = async (req, res) => {
    try {
        const totalDoctors = await Doctor.countDocuments({ isActive: { $ne: false } });
        const totalHospitals = await Hospital.countDocuments();
        const totalAdmins = await Admin.countDocuments();

        // Financial totals
        const financialTotals = await DoctorPayment.aggregate([
            { $match: { isActive: { $ne: false } } },
            {
                $group: {
                    _id: null,
                    totalReferral: { $sum: "$totalReferralAmount" },
                    totalPaid: { $sum: "$paidAmount" },
                    totalDue: { $sum: "$dueAmount" }
                }
            }
        ]);

        const totals = financialTotals[0] || { totalReferral: 0, totalPaid: 0, totalDue: 0 };

        // Hospital Distribution (number of doctors per hospital)
        const hospitalDistribution = await Doctor.aggregate([
            { $match: { isActive: { $ne: false } } },
            {
                $group: {
                    _id: "$hospitalId",
                    count: { $sum: 1 }
                }
            },
            {
                $lookup: {
                    from: "hospitals",
                    localField: "_id",
                    foreignField: "_id",
                    as: "hospital"
                }
            },
            { $unwind: { path: "$hospital", preserveNullAndEmptyArrays: true } },
            {
                $project: {
                    name: {
                        $cond: {
                            if: { $and: [ { $ne: [ "$hospital.branch", null ] }, { $ne: [ "$hospital.branch", "" ] } ] },
                            then: { $concat: [ "$hospital.hospitalName", " (", "$hospital.branch", ")" ] },
                            else: { $ifNull: [ "$hospital.hospitalName", "Not Associated" ] }
                        }
                    },
                    count: 1
                }
            }
        ]);

        // Top Doctors by Earnings
        const topDoctors = await DoctorPayment.aggregate([
            { $match: { isActive: { $ne: false } } },
            {
                $group: {
                    _id: "$doctorId",
                    totalEarnings: { $sum: "$totalReferralAmount" },
                    paid: { $sum: "$paidAmount" },
                    due: { $sum: "$dueAmount" }
                }
            },
            { $sort: { totalEarnings: -1 } },
            { $limit: 5 },
            {
                $lookup: {
                    from: "doctors",
                    localField: "_id",
                    foreignField: "_id",
                    as: "doctor"
                }
            },
            { $unwind: { path: "$doctor", preserveNullAndEmptyArrays: true } },
            {
                $project: {
                    name: { $ifNull: ["$doctor.doctorName", "Unknown Doctor"] },
                    totalEarnings: 1,
                    paid: 1,
                    due: 1
                }
            }
        ]);

        // Recent Payments
        const recentPayments = await DoctorPayment.aggregate([
            { $match: { isActive: { $ne: false } } },
            { $sort: { createdAt: -1 } },
            { $limit: 5 },
            {
                $lookup: {
                    from: "doctors",
                    localField: "doctorId",
                    foreignField: "_id",
                    as: "doctor"
                }
            },
            { $unwind: { path: "$doctor", preserveNullAndEmptyArrays: true } },
            {
                $lookup: {
                    from: "hospitals",
                    localField: "hospitalId",
                    foreignField: "_id",
                    as: "hospital"
                }
            },
            { $unwind: { path: "$hospital", preserveNullAndEmptyArrays: true } },
            {
                $project: {
                    doctorName: { $ifNull: ["$doctor.doctorName", "Unknown Doctor"] },
                    hospitalName: {
                        $cond: {
                            if: { $and: [ { $ne: [ "$hospital.branch", null ] }, { $ne: [ "$hospital.branch", "" ] } ] },
                            then: { $concat: [ "$hospital.hospitalName", " (", "$hospital.branch", ")" ] },
                            else: { $ifNull: [ "$hospital.hospitalName", "Not Associated" ] }
                        }
                    },
                    totalReferralAmount: 1,
                    paidAmount: 1,
                    dueAmount: 1,
                    paymentStatus: 1,
                    createdAt: 1
                }
            }
        ]);

        res.status(200).json({
            success: true,
            data: {
                totalDoctors,
                totalHospitals,
                totalAdmins,
                totalReferral: totals.totalReferral,
                totalPaid: totals.totalPaid,
                totalDue: totals.totalDue,
                hospitalDistribution,
                topDoctors,
                recentPayments
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const Counter = require("../models/Counter");

const DOCTOR_COUNTER_ID = "doctorCode";

const escapeRegex = (str) => String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Format yymmdd in IST (Asia/Kolkata), matching patient registration date format
const getIstShortDateCode = (date = new Date()) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        year: "2-digit",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);
    const map = {};
    for (const part of parts) {
        if (part.type !== "literal") map[part.type] = part.value;
    }
    return `${map.year}${map.month}${map.day}`;
};

const getNextDoctorSeq = async () => {
    const existing = await Counter.findById(DOCTOR_COUNTER_ID);
    if (existing) {
        return existing.seq + 1;
    }
    const currentTotal = await Doctor.countDocuments();
    return currentTotal + 1;
};

const allocateDoctorSeq = async () => {
    const existing = await Counter.findById(DOCTOR_COUNTER_ID);
    if (!existing) {
        const currentTotal = await Doctor.countDocuments();
        try {
            await Counter.create({ _id: DOCTOR_COUNTER_ID, seq: currentTotal });
        } catch (err) {
            // Ignore race if initialized concurrently
        }
    }
    const counter = await Counter.findByIdAndUpdate(
        { _id: DOCTOR_COUNTER_ID },
        { $inc: { seq: 1 } },
        { returnDocument: "after", upsert: true }
    );
    return counter.seq;
};

const buildFormattedDoctorCode = async (hospitalId, affiliationType = "HOSPITAL", seq = 1) => {
    let prefix = "";
    if (hospitalId) {
        const hosp = await Hospital.findById(hospitalId).select("code").lean();
        if (hosp && hosp.code) {
            prefix = String(hosp.code).trim().toUpperCase();
        }
    }
    if (!prefix) {
        prefix = affiliationType === "LAB" ? "LAB" : "DOC";
    }
    const shortDate = getIstShortDateCode();
    const paddedCount = String(seq).padStart(2, "0");
    return `${prefix}-${shortDate}-${paddedCount}`;
};

// @desc    Preview next Doctor Registration Code
// @route   GET /api/admin/doctors/next-code
exports.getNextDoctorCode = async (req, res) => {
    try {
        const { hospitalId, labId, affiliationType } = req.query || {};
        let resolvedHospitalId = hospitalId || "";
        if ((affiliationType === "LAB" || !resolvedHospitalId) && labId) {
            const Lab = require("../models/Lab");
            const labObj = await Lab.findById(labId).select("hospital").lean();
            if (labObj && labObj.hospital) {
                resolvedHospitalId = String(labObj.hospital);
            }
        }
        const nextSeq = await getNextDoctorSeq();
        const nextDoctorCode = await buildFormattedDoctorCode(resolvedHospitalId, affiliationType || "HOSPITAL", nextSeq);
        res.status(200).json({
            success: true,
            data: { nextDoctorCode, nextSeq }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Doctor Management
exports.getDoctors = async (req, res) => {
    try {
        const doctors = await Doctor.find({ isActive: { $ne: false } })
            .populate("hospitalId")
            .populate("labId");
        res.status(200).json({ success: true, data: doctors });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.addDoctor = async (req, res) => {
    try {
        const {
            doctorName,
            hospitalId,
            labId,
            affiliationType,
            labName,
            branch,
            completeAddress,
            degree,
            specialization,
            referralPercentage,
            periodType,
            periodStartDate,
            periodEndDate,
            dateOfBirth,
            gender,
            mobileNumber,
            email,
            reportDeliveryMethod,
            status
        } = req.body;

        // Resolve hospitalId for lab affiliation
        let resolvedHospitalId = hospitalId;
        if (affiliationType === "LAB" && labId) {
            const Lab = require("../models/Lab");
            const labObj = await Lab.findById(labId);
            if (labObj) {
                resolvedHospitalId = labObj.hospital;
            }
        }

        const seq = await allocateDoctorSeq();
        const newDoctorCode = await buildFormattedDoctorCode(resolvedHospitalId, affiliationType || "HOSPITAL", seq);

        const doctor = await Doctor.create({
            doctorCode: newDoctorCode,
            doctorName,
            affiliationType: affiliationType || "HOSPITAL",
            hospitalId: resolvedHospitalId || undefined,
            labId: affiliationType === "LAB" ? (labId || undefined) : undefined,
            labName: affiliationType === "LAB" ? labName : undefined,
            branch: affiliationType === "LAB" ? branch : undefined,
            completeAddress: affiliationType === "LAB" ? completeAddress : undefined,
            degree: affiliationType === "LAB" ? undefined : degree,
            specialization: affiliationType === "LAB" ? undefined : specialization,
            referralPercentage: Number(referralPercentage) || 0,
            periodType: periodType || "WEEKLY",
            periodStartDate: periodStartDate || undefined,
            periodEndDate: periodEndDate || undefined,
            dateOfBirth: dateOfBirth || undefined,
            gender,
            mobileNumber: mobileNumber ? String(mobileNumber).trim() : "",
            email: email ? String(email).trim() : "",
            reportDeliveryMethod: reportDeliveryMethod || "MAIL",
            status,
            createdBy: req.user.id
        });

        res.status(201).json({
            success: true,
            data: doctor
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateDoctor = async (req, res) => {
    try {
        const {
            doctorName,
            hospitalId,
            labId,
            affiliationType,
            labName,
            branch,
            completeAddress,
            degree,
            specialization,
            referralPercentage,
            periodType,
            periodStartDate,
            periodEndDate,
            dateOfBirth,
            gender,
            mobileNumber,
            email,
            reportDeliveryMethod,
            status
        } = req.body;

        // Resolve hospitalId for lab affiliation
        let resolvedHospitalId = hospitalId;
        if (affiliationType === "LAB" && labId) {
            const Lab = require("../models/Lab");
            const labObj = await Lab.findById(labId);
            if (labObj) {
                resolvedHospitalId = labObj.hospital;
            }
        }

        const doctor = await Doctor.findByIdAndUpdate(
            req.params.id,
            {
                doctorName,
                affiliationType: affiliationType || "HOSPITAL",
                hospitalId: resolvedHospitalId || undefined,
                labId: affiliationType === "LAB" ? (labId || undefined) : undefined,
                labName: affiliationType === "LAB" ? labName : undefined,
                branch: affiliationType === "LAB" ? branch : undefined,
                completeAddress: affiliationType === "LAB" ? completeAddress : undefined,
                degree: affiliationType === "LAB" ? undefined : degree,
                specialization: affiliationType === "LAB" ? undefined : specialization,
                referralPercentage: Number(referralPercentage) || 0,
                periodType: periodType || "WEEKLY",
                periodStartDate: periodStartDate || undefined,
                periodEndDate: periodEndDate || undefined,
                dateOfBirth: dateOfBirth || undefined,
                gender,
                mobileNumber: mobileNumber !== undefined ? String(mobileNumber).trim() : "",
                email: email !== undefined ? String(email).trim() : "",
                reportDeliveryMethod: reportDeliveryMethod || "MAIL",
                status,
                updatedBy: req.user.id
            },
            { returnDocument: 'after' }
        );

        res.status(200).json({
            success: true,
            data: doctor
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteDoctor = async (req, res) => {
    try {
        await Doctor.findByIdAndUpdate(req.params.id, { isActive: false });
        await DoctorPayment.updateMany({ doctorId: req.params.id }, { isActive: false });
        res.status(200).json({ success: true, message: "Doctor deleted successfully" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Hospital Management
const Lab = require("../models/Lab");

exports.getHospitals = async (req, res) => {
    try {
        const hospitals = await Hospital.find().populate("labs");
        res.status(200).json({ success: true, data: hospitals });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.addHospital = async (req, res) => {
    try {
        const { labs, code, ...hospitalData } = req.body;
        const normalizedCode = code !== undefined && code !== null ? String(code).trim().toUpperCase() : "";
        if (!normalizedCode) {
            return res.status(400).json({
                success: false,
                message: "Hospital code is required and must be unique."
            });
        }

        const duplicateHospital = await Hospital.findOne({
            code: new RegExp(`^${escapeRegex(normalizedCode)}$`, "i")
        }).lean();
        if (duplicateHospital) {
            return res.status(400).json({
                success: false,
                message: `Hospital code "${normalizedCode}" is already in use. Every hospital must have a unique code.`
            });
        }

        const payload = { ...hospitalData, code: normalizedCode, createdBy: req.user.id };
        const hospital = await Hospital.create(payload);

        if (labs && Array.isArray(labs) && labs.length > 0) {
            const labDocs = labs.map(labName => ({ labName, hospital: hospital._id }));
            const createdLabs = await Lab.insertMany(labDocs);
            hospital.labs = createdLabs.map(l => l._id);
            await hospital.save();
        }

        res.status(201).json({ success: true, data: hospital });
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(400).json({
                success: false,
                message: "Hospital code must be unique."
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateHospital = async (req, res) => {
    try {
        const { labs, code, ...hospitalData } = req.body;
        const updatePayload = { ...hospitalData };

        if (code !== undefined) {
            const normalizedCode = code !== null ? String(code).trim().toUpperCase() : "";
            if (!normalizedCode) {
                return res.status(400).json({
                    success: false,
                    message: "Hospital code cannot be empty and must be unique."
                });
            }
            const duplicateHospital = await Hospital.findOne({
                _id: { $ne: req.params.id },
                code: new RegExp(`^${escapeRegex(normalizedCode)}$`, "i")
            }).lean();
            if (duplicateHospital) {
                return res.status(400).json({
                    success: false,
                    message: `Hospital code "${normalizedCode}" is already in use. Every hospital must have a unique code.`
                });
            }
            updatePayload.code = normalizedCode;
        }

        const hospital = await Hospital.findByIdAndUpdate(req.params.id, updatePayload, { returnDocument: 'after' });
        if (!hospital) {
            return res.status(404).json({ success: false, message: "Hospital not found" });
        }

        if (labs && Array.isArray(labs)) {
            await Lab.deleteMany({ hospital: hospital._id });
            const labDocs = labs.map(labName => ({ labName, hospital: hospital._id }));
            const createdLabs = await Lab.insertMany(labDocs);
            hospital.labs = createdLabs.map(l => l._id);
            await hospital.save();
        }

        res.status(200).json({ success: true, data: hospital });
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(400).json({
                success: false,
                message: "Hospital code must be unique."
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteHospital = async (req, res) => {
    try {
        const labsForHospital = await Lab.find({ hospital: req.params.id }).select("_id").lean();
        const labIds = labsForHospital.map(l => l._id);

        const doctorFilter = {
            isActive: { $ne: false },
            $or: [
                { hospitalId: req.params.id },
                ...(labIds.length > 0 ? [{ labId: { $in: labIds } }] : [])
            ]
        };
        const linkedDoctorCount = await Doctor.countDocuments(doctorFilter);
        if (linkedDoctorCount > 0) {
            return res.status(400).json({
                success: false,
                message: `Cannot delete hospital: ${linkedDoctorCount} doctor(s) are currently associated with this hospital. Please remove or reassign them first.`
            });
        }

        await Hospital.findByIdAndDelete(req.params.id);
        await Lab.deleteMany({ hospital: req.params.id });
        res.status(200).json({ success: true, message: "Hospital deleted successfully" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.addAdmin = async (req, res) => {
    try {
        const { name, email, mobileNumber, password, role, roles, status } = req.body;

        const existingAdmin = await Admin.findOne({ email });
        if (existingAdmin) {
            return res.status(400).json({ success: false, message: "Staff/Admin with this email already exists" });
        }

        const assignedRoles = Array.isArray(roles) && roles.length > 0
            ? roles
            : (role ? [role] : ["admin"]);
        const primaryRole = assignedRoles[0] || "admin";

        const admin = await Admin.create({
            name,
            email,
            mobileNumber,
            password,
            role: primaryRole,
            roles: assignedRoles,
            status: status || "active"
        });

        res.status(201).json({
            success: true,
            data: {
                _id: admin._id,
                name: admin.name,
                email: admin.email,
                mobileNumber: admin.mobileNumber,
                role: admin.role,
                roles: admin.roles,
                status: admin.status
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.getAdmins = async (req, res) => {
    try {
        const admins = await Admin.find({}, "-password");
        res.status(200).json({ success: true, data: admins });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateAdmin = async (req, res) => {
    try {
        const { name, email, mobileNumber, password, role, roles, status } = req.body;
        const admin = await Admin.findById(req.params.id);
        if (!admin) {
            return res.status(404).json({ success: false, message: "Staff/Admin not found" });
        }
        if (name) admin.name = name;
        if (email) admin.email = email;
        if (mobileNumber !== undefined) admin.mobileNumber = mobileNumber;
        if (password) admin.password = password;
        if (Array.isArray(roles) && roles.length > 0) {
            admin.roles = roles;
            admin.role = roles[0];
        } else if (role) {
            admin.role = role;
            admin.roles = [role];
        }
        if (status) admin.status = status;

        await admin.save();
        const adminObj = admin.toObject();
        delete adminObj.password;

        res.status(200).json({ success: true, data: adminObj });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteAdmin = async (req, res) => {
    try {
        if (req.params.id === req.user.id) {
            return res.status(400).json({ success: false, message: "You cannot delete your own admin account" });
        }

        await Admin.findByIdAndDelete(req.params.id);
        res.status(200).json({ success: true, message: "Admin account deleted successfully" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};
