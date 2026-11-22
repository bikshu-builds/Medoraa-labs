const jwt = require("jsonwebtoken");

/**
 * Common Authentication & Authorization Middleware Generator
 *
 * Verifies the JWT token and checks if the user's role is authorized to access the route.
 * Admin role always has access to all routes by default.
 *
 * @param {string[]} allowedRoles - List of roles permitted to access the route.
 *                                  If empty, any valid authenticated user is allowed.
 */
const commonAuth = (allowedRoles = []) => {
  return (req, res, next) => {
    // 1. Extract token from Authorization header
    const authHeader = req.headers.authorization || req.header("Authorization");
    if (!authHeader) {
      return res.status(401).json({ success: false, message: "No token provided, authorization denied" });
    }

    const token = authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : authHeader;
    if (!token) {
      return res.status(401).json({ success: false, message: "No token provided, authorization denied" });
    }

    try {
      // 2. Verify JWT token
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = decoded;

      // Extract all assigned user roles (supporting both multi-role array and legacy role string)
      const userRoles = Array.isArray(req.user.roles) && req.user.roles.length > 0
        ? req.user.roles
        : [req.user.role || ""];

      // 3. Security Principle: admin always has full access to all resources
      if (userRoles.includes("admin")) {
        return next();
      }

      // 4. Role Guard: If allowedRoles is specified, verify user has at least one permitted role
      if (allowedRoles.length > 0 && !allowedRoles.some(r => userRoles.includes(r))) {
        return res.status(403).json({
          success: false,
          message: `Access denied: Role(s) [${userRoles.join(", ")}] not authorized to access this resource`
        });
      }

      next();
    } catch (err) {
      return res.status(401).json({ success: false, message: "Invalid or expired token" });
    }
  };
};

module.exports = { commonAuth };
