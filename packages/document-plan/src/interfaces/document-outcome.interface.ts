import { IVisitorAnswer } from './visitor-answer.interface';

/**
 * What was found for a visited address: a document (`document`, to draw) or an answer the visitor gets as it stands
 * (`answer`). Exactly one of the two is set.
 */
export interface IDocumentOutcome<T> {
  document?: T;
  answer?: IVisitorAnswer;
}
