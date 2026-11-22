const adminMiddleware = (req, res, next) => {
    const roles = Array.isArray(req.user?.roles) && req.user.roles.length > 0
        ? req.user.roles
        : [req.user?.role];
    if (roles.includes("admin")) {
        next();
    } else {
        res.status(403).json({ success: false, message: "Access denied: Admin only" });
    }
};

module.exports = adminMiddleware;
