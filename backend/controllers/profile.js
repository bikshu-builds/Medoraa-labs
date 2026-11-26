const Profile = require("../models/Profile");
const Doctor = require("../models/Doctor");
const Sample = require("../models/Sample");

// Helper to clean price and string values
const cleanValue = (val) => {
  if (val === undefined || val === null) return "-";
  const str = String(val).trim();
  return str === "" ? "-" : str;
};

// @desc    Get all profiles
// @route   GET /api/admin/profiles
exports.getProfiles = async (req, res) => {
  try {
    const { search, isActive } = req.query;
    let query = {};

    if (isActive !== undefined && isActive !== "ALL") {
      query.isActive = isActive === "true";
    }

    if (search && search.trim() !== "") {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ profileName: regex }, { code: regex }, { description: regex }];
    }

    const profiles = await Profile.find(query)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange sampleUsedForTest reportTime",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      })
      .populate("createdBy", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: profiles.length,
      data: profiles,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get single profile by ID
// @route   GET /api/admin/profiles/:id
exports.getProfileById = async (req, res) => {
  try {
    const profile = await Profile.findById(req.params.id)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange sampleUsedForTest reportTime",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      })
      .populate("createdBy", "name email");

    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    res.status(200).json({ success: true, data: profile });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Create a new profile
// @route   POST /api/admin/profiles
exports.createProfile = async (req, res) => {
  try {
    const {
      profileName,
      code,
      description,
      tests,
      labPrice,
      patientPrice,
      doctorPricing,
      isActive,
    } = req.body;

    if (!profileName || String(profileName).trim() === "") {
      return res.status(400).json({ success: false, message: "Profile Name is required" });
    }

    // Format tests array
    const testIds = Array.isArray(tests) ? tests.map((t) => (typeof t === "object" ? t._id : t)).filter(Boolean) : [];

    // Format doctorPricing array
    const formattedDoctorPricing = Array.isArray(doctorPricing)
      ? doctorPricing
          .filter((dp) => dp && dp.doctorId)
          .map((dp) => ({
            doctorId: typeof dp.doctorId === "object" ? dp.doctorId._id : dp.doctorId,
            labPrice: cleanValue(dp.labPrice),
            patientPrice: cleanValue(dp.patientPrice),
          }))
      : [];

    const newProfile = await Profile.create({
      profileName: String(profileName).trim(),
      code: code ? String(code).trim() : "",
      description: description ? String(description).trim() : "",
      tests: testIds,
      labPrice: cleanValue(labPrice),
      patientPrice: cleanValue(patientPrice),
      doctorPricing: formattedDoctorPricing,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      createdBy: req.user.id,
    });

    const populated = await Profile.findById(newProfile._id)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      });

    res.status(201).json({
      success: true,
      data: populated,
      message: "Profile created successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Update a profile
// @route   PUT /api/admin/profiles/:id
exports.updateProfile = async (req, res) => {
  try {
    const {
      profileName,
      code,
      description,
      tests,
      labPrice,
      patientPrice,
      doctorPricing,
      isActive,
    } = req.body;

    if (profileName !== undefined && String(profileName).trim() === "") {
      return res.status(400).json({ success: false, message: "Profile Name cannot be empty" });
    }

    const updateData = {};
    if (profileName !== undefined) updateData.profileName = String(profileName).trim();
    if (code !== undefined) updateData.code = String(code).trim();
    if (description !== undefined) updateData.description = String(description).trim();
    if (labPrice !== undefined) updateData.labPrice = cleanValue(labPrice);
    if (patientPrice !== undefined) updateData.patientPrice = cleanValue(patientPrice);
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);

    if (tests !== undefined && Array.isArray(tests)) {
      updateData.tests = tests.map((t) => (typeof t === "object" ? t._id : t)).filter(Boolean);
    }

    if (doctorPricing !== undefined && Array.isArray(doctorPricing)) {
      updateData.doctorPricing = doctorPricing
        .filter((dp) => dp && dp.doctorId)
        .map((dp) => ({
          doctorId: typeof dp.doctorId === "object" ? dp.doctorId._id : dp.doctorId,
          labPrice: cleanValue(dp.labPrice),
          patientPrice: cleanValue(dp.patientPrice),
        }));
    }

    const profile = await Profile.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    })
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      });

    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    res.status(200).json({
      success: true,
      data: profile,
      message: "Profile updated successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Update doctor pricing for a profile
// @route   PUT /api/admin/profiles/:id/doctor-pricing
exports.updateProfileDoctorPricing = async (req, res) => {
  try {
    const { doctorId, labPrice, patientPrice } = req.body;
    if (!doctorId) {
      return res.status(400).json({ success: false, message: "Doctor ID is required" });
    }

    const profile = await Profile.findById(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    if (!Array.isArray(profile.doctorPricing)) {
      profile.doctorPricing = [];
    }

    const existingIdx = profile.doctorPricing.findIndex(
      (dp) => String(typeof dp.doctorId === "object" ? dp.doctorId._id : dp.doctorId) === String(doctorId)
    );

    const cleanLab = cleanValue(labPrice);
    const cleanPatient = cleanValue(patientPrice);

    if (existingIdx > -1) {
      profile.doctorPricing[existingIdx].labPrice = cleanLab;
      profile.doctorPricing[existingIdx].patientPrice = cleanPatient;
    } else {
      profile.doctorPricing.push({
        doctorId,
        labPrice: cleanLab,
        patientPrice: cleanPatient,
      });
    }

    await profile.save();

    const populated = await Profile.findById(profile._id)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      });

    res.status(200).json({
      success: true,
      data: populated,
      message: "Profile doctor pricing updated successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Delete a profile
// @route   DELETE /api/admin/profiles/:id
exports.deleteProfile = async (req, res) => {
  try {
    const profile = await Profile.findById(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    await Profile.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: "Profile deleted successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
