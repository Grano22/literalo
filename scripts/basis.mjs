// The Basis decoder writes its bindings as text and runs it, which the security
// policy forbids. These two do the same without that, and replace the originals.
/* global usesDestructorStack, throwBindingError, runDestructors, createNamedFunction */
/* global emval_lookupTypes, emval_returnValue, emval_addMethodCaller */
function craftInvokerFunction(humanName, types, classType, invoker, fn) {
  const count = types.length - 2;
  if (count < 0) throwBindingError("argTypes array size mismatch!");
  const isMethod = types[1] !== null && classType !== null;
  const usesStack = usesDestructorStack(types);
  const returns = types[0].name !== "void";
  return createNamedFunction(humanName, function (...given) {
    if (given.length !== count)
      throwBindingError(
        `function ${humanName} called with ${given.length} arguments, expected ${count}`,
      );
    const stack = usesStack ? [] : null;
    const wired = isMethod ? [types[1].toWireType(stack, this)] : [];
    given.forEach((x, i) => wired.push(types[i + 2].toWireType(stack, x)));
    const result = invoker(fn, ...wired);
    const first = isMethod ? 1 : 2;
    if (usesStack) runDestructors(stack);
    else wired.forEach((x, i) => types[first + i].destructorFunction?.(x));
    return returns ? types[0].fromWireType(result) : undefined;
  });
}
function __emval_get_method_caller(argCount, argTypes, kind) {
  const [result, ...types] = emval_lookupTypes(argCount, argTypes);
  const names = types.map((type) => type.name).join(", ");
  return emval_addMethodCaller(
    createNamedFunction(
      `methodCaller<(${names}) => ${result.name}>`,
      (object, method, destructors, args) => {
        let offset = 0;
        const given = types.map((type) => {
          const value = type.readValueFromPointer(args + offset);
          offset += type.argPackAdvance;
          return value;
        });
        const value =
          kind === 1
            ? new method(...given)
            : method.call(...(kind === 0 ? [object] : []), ...given);
        if (!result.isVoid)
          return emval_returnValue(result, destructors, value);
      },
    ),
  );
}

/** Fails when the decoder changed, so that nothing is left out silently. */
export function withoutEval(code) {
  const parts = [
    [
      "function createJsInvoker(",
      "var __embind_register_class_constructor=",
      craftInvokerFunction,
    ],
    [
      "var __emval_get_method_caller=",
      "var __emval_get_module_property=",
      __emval_get_method_caller,
    ],
  ];
  for (const [start, end, next] of parts) {
    const [from, to] = [code.indexOf(start), code.indexOf(end)];
    if (from < 0 || to < from)
      throw Error("The Basis decoder changed: " + start);
    code = code.slice(0, from) + next + "\n" + code.slice(to);
  }
  if (/newFunc\(Function|new Function|\beval\(/.test(code))
    throw Error("The Basis decoder still runs text as code");
  return code;
}
