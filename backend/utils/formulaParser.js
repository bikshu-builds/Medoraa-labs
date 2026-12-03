/**
 * Safe Mathematical Expression Parser and Validator
 * Strictly avoids eval() and Function() constructor
 */

const ALLOWED_FUNCTIONS = ["abs", "round", "ceil", "floor", "sqrt", "min", "max", "log", "pow"];

/**
 * Tokenize a math expression into numbers, identifiers, operators, and parentheses
 */
function tokenize(expression) {
  if (typeof expression !== "string") {
    throw new Error("Expression must be a string");
  }

  const tokens = [];
  let i = 0;
  const str = expression.trim();

  while (i < str.length) {
    const ch = str[i];

    // Skip whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number (integer or float)
    if (/[0-9]/.test(ch) || (ch === "." && i + 1 < str.length && /[0-9]/.test(str[i + 1]))) {
      let numStr = "";
      let hasDot = false;
      while (i < str.length && (/[0-9]/.test(str[i]) || (str[i] === "." && !hasDot))) {
        if (str[i] === ".") hasDot = true;
        numStr += str[i];
        i++;
      }
      tokens.push({ type: "NUMBER", value: parseFloat(numStr) });
      continue;
    }

    // Identifier (variable or function name)
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = "";
      while (i < str.length && /[a-zA-Z0-9_]/.test(str[i])) {
        ident += str[i];
        i++;
      }
      tokens.push({ type: "IDENTIFIER", value: ident });
      continue;
    }

    // Operators
    if (["+", "-", "*", "/", "%", "^"].includes(ch)) {
      tokens.push({ type: "OPERATOR", value: ch });
      i++;
      continue;
    }

    // Parentheses & commas
    if (ch === "(" || ch === ")") {
      tokens.push({ type: "PAREN", value: ch });
      i++;
      continue;
    }

    if (ch === ",") {
      tokens.push({ type: "COMMA", value: ch });
      i++;
      continue;
    }

    // Any other character is invalid
    throw new Error(`Invalid character in expression: '${ch}' at position ${i}`);
  }

  return tokens;
}

/**
 * Extract all variable names from an expression
 */
function extractVariables(expression) {
  const tokens = tokenize(expression);
  const variables = new Set();

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === "IDENTIFIER") {
      // Check if it's followed by '(' -> function call
      const isFunction = i + 1 < tokens.length && tokens[i + 1].type === "PAREN" && tokens[i + 1].value === "(";
      if (!isFunction) {
        variables.add(token.value);
      } else if (!ALLOWED_FUNCTIONS.includes(token.value.toLowerCase())) {
        throw new Error(`Unsupported function: '${token.value}'. Allowed functions: ${ALLOWED_FUNCTIONS.join(", ")}`);
      }
    }
  }

  return Array.from(variables);
}

/**
 * Convert Infix tokens to Reverse Polish Notation (RPN) using Shunting-Yard algorithm
 */
function toRPN(tokens) {
  const outputQueue = [];
  const operatorStack = [];

  const precedence = {
    "+": 1,
    "-": 1,
    "*": 2,
    "/": 2,
    "%": 2,
    "^": 3,
    "u-": 4, // Unary minus
    "u+": 4, // Unary plus
  };

  const associativity = {
    "+": "LEFT",
    "-": "LEFT",
    "*": "LEFT",
    "/": "LEFT",
    "%": "LEFT",
    "^": "RIGHT",
    "u-": "RIGHT",
    "u+": "RIGHT",
  };

  let prevToken = null;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    if (token.type === "NUMBER") {
      outputQueue.push(token);
    } else if (token.type === "IDENTIFIER") {
      const isFunction = i + 1 < tokens.length && tokens[i + 1].type === "PAREN" && tokens[i + 1].value === "(";
      if (isFunction) {
        operatorStack.push({ type: "FUNCTION", value: token.value.toLowerCase() });
      } else {
        outputQueue.push(token);
      }
    } else if (token.type === "COMMA") {
      while (
        operatorStack.length > 0 &&
        operatorStack[operatorStack.length - 1].value !== "("
      ) {
        outputQueue.push(operatorStack.pop());
      }
      if (operatorStack.length === 0) {
        throw new Error("Misplaced comma or mismatched parentheses");
      }
    } else if (token.type === "OPERATOR") {
      let op = token.value;

      // Detect unary operators
      if (
        (op === "-" || op === "+") &&
        (!prevToken ||
          prevToken.type === "OPERATOR" ||
          (prevToken.type === "PAREN" && prevToken.value === "(") ||
          prevToken.type === "COMMA")
      ) {
        op = op === "-" ? "u-" : "u+";
      }

      while (
        operatorStack.length > 0 &&
        operatorStack[operatorStack.length - 1].value !== "(" &&
        (precedence[operatorStack[operatorStack.length - 1].value] > precedence[op] ||
          (precedence[operatorStack[operatorStack.length - 1].value] === precedence[op] &&
            associativity[op] === "LEFT"))
      ) {
        outputQueue.push(operatorStack.pop());
      }

      operatorStack.push({ type: "OPERATOR", value: op });
    } else if (token.type === "PAREN" && token.value === "(") {
      operatorStack.push(token);
    } else if (token.type === "PAREN" && token.value === ")") {
      while (
        operatorStack.length > 0 &&
        operatorStack[operatorStack.length - 1].value !== "("
      ) {
        outputQueue.push(operatorStack.pop());
      }

      if (operatorStack.length === 0) {
        throw new Error("Mismatched parentheses: unexpected closing ')'");
      }

      operatorStack.pop();

      if (
        operatorStack.length > 0 &&
        operatorStack[operatorStack.length - 1].type === "FUNCTION"
      ) {
        outputQueue.push(operatorStack.pop());
      }
    }

    prevToken = token;
  }

  while (operatorStack.length > 0) {
    const op = operatorStack.pop();
    if (op.type === "PAREN") {
      throw new Error("Mismatched parentheses: unclosed '('");
    }
    outputQueue.push(op);
  }

  return outputQueue;
}

/**
 * Safely evaluate RPN tokens with variable context
 */
function evaluateRPN(rpn, context = {}) {
  const stack = [];

  for (const token of rpn) {
    if (token.type === "NUMBER") {
      stack.push(token.value);
    } else if (token.type === "IDENTIFIER") {
      const varName = token.value;
      if (!(varName in context)) {
        throw new Error(`Variable '${varName}' has no defined value`);
      }
      const val = parseFloat(context[varName]);
      if (isNaN(val)) {
        throw new Error(`Variable '${varName}' value is not a valid number`);
      }
      stack.push(val);
    } else if (token.type === "OPERATOR") {
      const op = token.value;
      if (op === "u-") {
        if (stack.length < 1) throw new Error("Invalid expression syntax for unary minus");
        stack.push(-stack.pop());
      } else if (op === "u+") {
        if (stack.length < 1) throw new Error("Invalid expression syntax for unary plus");
        stack.push(+stack.pop());
      } else {
        if (stack.length < 2) throw new Error(`Invalid syntax for operator '${op}'`);
        const b = stack.pop();
        const a = stack.pop();

        switch (op) {
          case "+":
            stack.push(a + b);
            break;
          case "-":
            stack.push(a - b);
            break;
          case "*":
            stack.push(a * b);
            break;
          case "/":
            if (b === 0) throw new Error("Division by zero");
            stack.push(a / b);
            break;
          case "%":
            if (b === 0) throw new Error("Modulo by zero");
            stack.push(a % b);
            break;
          case "^":
            stack.push(Math.pow(a, b));
            break;
          default:
            throw new Error(`Unknown operator: ${op}`);
        }
      }
    } else if (token.type === "FUNCTION") {
      const fnName = token.value;
      if (stack.length < 1) throw new Error(`Missing arguments for function '${fnName}'`);

      switch (fnName) {
        case "abs":
          stack.push(Math.abs(stack.pop()));
          break;
        case "round":
          stack.push(Math.round(stack.pop()));
          break;
        case "ceil":
          stack.push(Math.ceil(stack.pop()));
          break;
        case "floor":
          stack.push(Math.floor(stack.pop()));
          break;
        case "sqrt": {
          const val = stack.pop();
          if (val < 0) throw new Error("Square root of negative number");
          stack.push(Math.sqrt(val));
          break;
        }
        case "log": {
          const val = stack.pop();
          if (val <= 0) throw new Error("Logarithm of non-positive number");
          stack.push(Math.log(val));
          break;
        }
        case "min": {
          if (stack.length < 2) throw new Error("Function 'min' requires 2 arguments");
          const b = stack.pop();
          const a = stack.pop();
          stack.push(Math.min(a, b));
          break;
        }
        case "max": {
          if (stack.length < 2) throw new Error("Function 'max' requires 2 arguments");
          const b = stack.pop();
          const a = stack.pop();
          stack.push(Math.max(a, b));
          break;
        }
        case "pow": {
          if (stack.length < 2) throw new Error("Function 'pow' requires 2 arguments");
          const b = stack.pop();
          const a = stack.pop();
          stack.push(Math.pow(a, b));
          break;
        }
        default:
          throw new Error(`Unsupported function: ${fnName}`);
      }
    }
  }

  if (stack.length !== 1) {
    throw new Error("Invalid formula expression: operators and operands do not balance");
  }

  return stack[0];
}

/**
 * Validate a single formula expression
 */
function validateFormula(expression, allowedKeys = []) {
  if (!expression || typeof expression !== "string" || !expression.trim()) {
    return {
      isValid: false,
      error: "Formula expression cannot be empty",
      variables: [],
    };
  }

  try {
    const variables = extractVariables(expression);
    const allowedSet = new Set(allowedKeys.map((k) => String(k).trim()));
    const missingVariables = variables.filter((v) => !allowedSet.has(v));

    if (missingVariables.length > 0) {
      return {
        isValid: false,
        error: `Variable '${missingVariables[0]}' is not defined.`,
        variables,
        missingVariables,
      };
    }

    const tokens = tokenize(expression);
    const rpn = toRPN(tokens);

    const dummyContext = {};
    for (const v of variables) {
      dummyContext[v] = 1;
    }
    evaluateRPN(rpn, dummyContext);

    return {
      isValid: true,
      variables,
      error: null,
    };
  } catch (err) {
    return {
      isValid: false,
      error: err.message,
      variables: [],
    };
  }
}

/**
 * Validate a chain of formulas with inter-dependencies, checking for:
 * 1. Required outputName and outputKey
 * 2. Unique outputKeys
 * 3. Undefined variables (checking against inputKeys AND other formula outputKeys)
 * 4. Self-references
 * 5. Circular dependencies (DAG cycle detection)
 * 6. Valid mathematical syntax
 */
function validateFormulaChain(formulas = [], inputKeys = []) {
  if (!Array.isArray(formulas) || formulas.length === 0) {
    return {
      isValid: true,
      executionOrder: [],
      error: null,
    };
  }

  const inputSet = new Set(inputKeys.map((k) => String(k).trim()));
  const outputKeyMap = new Map();
  const formulaKeys = [];

  // 1. Basic validation and uniqueness of outputKeys
  for (let i = 0; i < formulas.length; i++) {
    const f = formulas[i];
    const key = f.outputKey ? String(f.outputKey).trim() : "";
    const name = f.outputName ? String(f.outputName).trim() : "";
    const exp = f.expression ? String(f.expression).trim() : "";

    if (!name) {
      return {
        isValid: false,
        error: `Formula #${i + 1}: Output Name is required.`,
      };
    }
    if (!key) {
      return {
        isValid: false,
        error: `Formula #${i + 1} ('${name}'): Output Key is required.`,
      };
    }
    if (!exp) {
      return {
        isValid: false,
        error: `Formula #${i + 1} ('${name}'): Expression is required.`,
      };
    }

    const lowerKey = key.toLowerCase();
    if (outputKeyMap.has(lowerKey)) {
      return {
        isValid: false,
        error: `Duplicate formula output key: '${key}'. Each formula must have a unique output key.`,
      };
    }
    outputKeyMap.set(lowerKey, key);
    formulaKeys.push(key);
  }

  // Combined universe of valid variable names
  const allKnownKeys = new Set([...inputSet, ...formulaKeys]);
  const depGraph = {};
  const allDependencies = {};
  const formulaMap = new Map();

  // 2. Syntax check and undefined variable check
  for (const f of formulas) {
    const key = f.outputKey.trim();
    formulaMap.set(key, f);

    let vars;
    try {
      vars = extractVariables(f.expression);
      // Validate math syntax with dummy values
      const tokens = tokenize(f.expression);
      toRPN(tokens);
    } catch (err) {
      return {
        isValid: false,
        error: `Syntax error in formula '${f.outputName}' (${key}): ${err.message}`,
      };
    }

    // Check self-reference
    if (vars.includes(key)) {
      return {
        isValid: false,
        error: `Formula '${f.outputName}' (${key}) cannot reference its own output key '${key}'.`,
      };
    }

    // Check undefined variables
    const missing = vars.filter((v) => !allKnownKeys.has(v));
    if (missing.length > 0) {
      return {
        isValid: false,
        error: `Variable '${missing[0]}' is not defined in formula '${f.outputName}'.`,
        missingVariable: missing[0],
      };
    }

    // Combined dependencies
    depGraph[key] = vars.filter((v) => formulaKeys.includes(v));
    allDependencies[key] = vars;
  }

  // 3. Topological sort and circular dependency detection using Kahn's algorithm
  const inDegree = {};
  const adjList = {};

  for (const k of formulaKeys) {
    inDegree[k] = depGraph[k].length;
    adjList[k] = [];
  }

  for (const [node, deps] of Object.entries(depGraph)) {
    for (const dep of deps) {
      adjList[dep].push(node);
    }
  }

  const queue = formulaKeys.filter((k) => inDegree[k] === 0);
  const executionOrder = [];

  while (queue.length > 0) {
    const curr = queue.shift();
    executionOrder.push(curr);
    for (const neighbor of adjList[curr]) {
      inDegree[neighbor]--;
      if (inDegree[neighbor] === 0) {
        queue.push(neighbor);
      }
    }
  }

  if (executionOrder.length < formulaKeys.length) {
    const cycleNodes = formulaKeys.filter((k) => inDegree[k] > 0);
    return {
      isValid: false,
      error: `Circular dependency detected involving formula(s): ${cycleNodes.join(" <-> ")}. Formulas cannot depend on each other in a loop.`,
    };
  }

  return {
    isValid: true,
    executionOrder,
    depGraph,
    allDependencies,
    error: null,
  };
}

/**
 * Safely calculate the result of an expression given user inputs
 */
function safeCalculate(expression, inputs = {}) {
  const tokens = tokenize(expression);
  const rpn = toRPN(tokens);
  return evaluateRPN(rpn, inputs);
}

/**
 * Execute a chain of formulas in topological order
 */
function evaluateFormulaChain(formulas, inputValues = {}, executionOrder = null) {
  const context = { ...inputValues };
  const outputs = {};
  const formulaMap = new Map();

  for (const f of formulas) {
    formulaMap.set(f.outputKey.trim(), f);
  }

  const order =
    executionOrder ||
    validateFormulaChain(formulas, Object.keys(inputValues)).executionOrder;

  for (const key of order) {
    const formula = formulaMap.get(key);
    if (!formula) continue;

    try {
      const val = safeCalculate(formula.expression, context);
      const absVal = Math.abs(val);
      const rounded = Math.round((absVal + Number.EPSILON) * 10) / 10;
      context[key] = rounded;
      outputs[key] = {
        name: formula.outputName,
        unit: formula.unit || "",
        referenceRange: formula.referenceRange || "-",
        referenceRanges: Array.isArray(formula.referenceRanges) ? formula.referenceRanges : undefined,
        displayOrder: Number.isFinite(Number(formula.displayOrder)) && Number(formula.displayOrder) > 0 ? Number(formula.displayOrder) : null,
        value: rounded,
      };
    } catch (err) {
      context[key] = NaN;
      outputs[key] = {
        name: formula.outputName,
        unit: formula.unit || "",
        referenceRange: formula.referenceRange || "-",
        referenceRanges: Array.isArray(formula.referenceRanges) ? formula.referenceRanges : undefined,
        displayOrder: Number.isFinite(Number(formula.displayOrder)) && Number(formula.displayOrder) > 0 ? Number(formula.displayOrder) : null,
        value: null,
        error: err.message,
      };
    }
  }

  return { context, outputs, executionOrder: order };
}

module.exports = {
  tokenize,
  extractVariables,
  toRPN,
  evaluateRPN,
  validateFormula,
  validateFormulaChain,
  safeCalculate,
  evaluateFormulaChain,
  ALLOWED_FUNCTIONS,
};
