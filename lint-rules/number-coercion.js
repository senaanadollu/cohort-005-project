// Number() turns "" into 0 and "abc" into NaN, so a route param or a form
// field coerced with it reaches the query as a valid-looking id. Parse those
// values with a zod schema (z.coerce.number()) through ~/lib/validation.
//
// Flags Number(params.x), Number(formData.get("x")) and
// Number(searchParams.get("x")), whatever the object in front of them.

const UNTRUSTED_SOURCES = new Set(["params", "formData", "searchParams"]);

// The last name in a chain: `params`, `args.params`, `url.searchParams`.
const tailName = (node) => {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression" && !node.computed) {
    return node.property.name;
  }
  return undefined;
};

const isParamRead = (node) =>
  node.type === "MemberExpression" && tailName(node.object) === "params";

const isGetOnUntrusted = (node) =>
  node.type === "CallExpression" &&
  node.callee.type === "MemberExpression" &&
  !node.callee.computed &&
  node.callee.property.name === "get" &&
  UNTRUSTED_SOURCES.has(tailName(node.callee.object));

const noNumberCoercion = {
  meta: {
    type: "problem",
    messages: {
      coerced:
        'Number() on a route param or form value lets "" through as 0. Parse it with a zod schema (z.coerce.number()) via parseParams or parseFormData in ~/lib/validation.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (
          node.callee.type !== "Identifier" ||
          node.callee.name !== "Number"
        ) {
          return;
        }
        const [arg] = node.arguments;
        if (!arg) return;
        if (isParamRead(arg) || isGetOnUntrusted(arg)) {
          context.report({ node: arg, messageId: "coerced" });
        }
      },
    };
  },
};

export default {
  meta: { name: "input" },
  rules: { "no-number-coercion": noNumberCoercion },
};
