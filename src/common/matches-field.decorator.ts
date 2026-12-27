import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'matchesField', async: false })
class MatchesFieldConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const [field] = args.constraints as [string];
    const object = args.object as Record<string, unknown>;
    return typeof value === 'string' && value === object[field];
  }

  defaultMessage(args: ValidationArguments): string {
    const [field] = args.constraints as [string];
    return `${args.property} must match ${field}`;
  }
}

export function MatchesField(
  field: string,
  options?: ValidationOptions,
): PropertyDecorator {
  return (target, propertyKey) => {
    registerDecorator({
      target: target.constructor,
      propertyName: String(propertyKey),
      options,
      constraints: [field],
      validator: MatchesFieldConstraint,
    });
  };
}
