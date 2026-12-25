/** Upper-case the first character — turns an emitted value name into its PascalCase type name. */
const pascalCase = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

export default pascalCase;
