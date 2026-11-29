import type {
  ModelSerializerFunction,
  Parsable,
  ParsableFactory,
  RequestInformation,
} from '@microsoft/kiota-abstractions'
import type {
  Attachment as SdkAttachment,
  Calendar as SdkCalendar,
  DateTimeTimeZone as SdkDateTimeTimeZone,
  Event as SdkEvent,
  EventCollectionResponse as SdkEventCollectionResponse,
  MailFolder as SdkMailFolder,
  Message as SdkMessage,
  MessageCollectionResponse as SdkMessageCollectionResponse,
  PatternedRecurrence as SdkPatternedRecurrence,
  Recipient as SdkRecipient,
} from '@microsoft/msgraph-sdk/models/index.js'
import type { ODataError as SdkODataError } from '@microsoft/msgraph-sdk/models/oDataErrors/index.js'
import type { UsersServiceClient } from '@microsoft/msgraph-sdk-users'

/*
 * The Microsoft Graph client of the mail and calendar adapters (`server/microsoft/graph-client.ts`):
 * the Graph SDK (`@microsoft/msgraph-sdk`), collections read up to a count, and JSON batches.
 * Kept in `shared` so the server's unit tests, which run without Nitro, see it too; the imports
 * of the SDK's types make this file a module, which adds to the global namespace.
 */
declare global {
  namespace Graph {
    /** The SDK's fluent client (`api.me.messages…`). */
    type Api = UsersServiceClient
    /** A model of the SDK, such as a `Message`. */
    type Model = Parsable
    /** How the SDK reads a model from JSON (`createMessageFromDiscriminatorValue` and the like). */
    type Factory<Read extends Model> = ParsableFactory<Read>
    /** How the SDK writes a model as JSON (`serializeMessage` and the like). */
    type Serializer<Written extends Model> = ModelSerializerFunction<Written>
    /** A call as the SDK describes it before sending, for a batch (`….toGetRequestInformation(…)`). */
    type Request = RequestInformation

    /*
     * The SDK's models the adapters read, named here once: every property optional, as Graph
     * only sends what `$select` asked for.
     */
    type Attachment = SdkAttachment
    type Calendar = SdkCalendar
    type DateTimeTimeZone = SdkDateTimeTimeZone
    type Event = SdkEvent
    type EventCollectionResponse = SdkEventCollectionResponse
    type MailFolder = SdkMailFolder
    type Message = SdkMessage
    type MessageCollectionResponse = SdkMessageCollectionResponse
    /** Graph's JSON error, as the SDK reads a refusal. */
    type ODataError = SdkODataError
    type PatternedRecurrence = SdkPatternedRecurrence
    type Recipient = SdkRecipient

    /**
     * What Graph said when it refused: the status (`undefined` when no answer came that the SDK
     * could read), its error code and message, as far as given, and its id of the request, for
     * its support.
     */
    interface Refusal {
      status: number | undefined
      code: string | undefined
      message: string | undefined
      requestId: string | undefined
    }

    /** A page of a collection, as the SDK reads one. */
    interface Page<Item extends Model> extends Model {
      value?: Item[] | null
      odataNextLink?: string | null
    }

    /**
     * How to read a collection: the SDK's model of its pages (to read the next ones), the
     * headers of every page, and how to parse an entry (`undefined`: skipped).
     */
    interface Collection<Item extends Model, Entry> {
      page: Factory<Page<Item>>
      headers?: Record<string, string[]>
      parse: (item: Item) => Entry | undefined
    }

    /** The entries read of a collection, and whether Graph has more. */
    interface Collected<Entry> {
      entries: Entry[]
      more: boolean
    }

    /** Graph's answer to one request of a batch. */
    interface Answer {
      /** Graph's status; `undefined` when the batch held no answer to the request. */
      status: number | undefined
      /**
       * The answer's body as this model of the SDK, `undefined` without one; name the model,
       * as the SDK's factories do not (`read<Graph.Message>(createMessageFrom…)`). For a
       * refusal it throws what the SDK throws when a call on its own is refused.
       */
      read: <Item extends Model>(factory: Factory<Item>) => Item | undefined
    }

    /** The SDK's client for one access token, its paging up to a count, and its JSON batches. */
    interface Session {
      api: Api
      /**
       * Up to `limit` entries of the collection whose first page is `page`, completed by next
       * links when Graph answers short or an entry does not parse.
       */
      collect: <Item extends Model, Entry>(
        page: Page<Item> | undefined,
        options: { limit: number; collection: Collection<Item, Entry> },
      ) => Promise<Collected<Entry>>
      /**
       * Graph's answers to these requests, in their order, sent as JSON batches. A refused
       * token in any answer throws, so it is refreshed.
       */
      batch: (requests: readonly Request[]) => Promise<Answer[]>
      /**
       * Several collections, the first pages (`request`) in one batch: each collected as
       * `collect` does, and returned with its reading. A refusal of any first page throws.
       */
      collectEach: <Item extends Model, Entry, Reading extends { request: Request }>(
        readings: readonly Reading[],
        options: { limit: number; collection: Collection<Item, Entry> },
      ) => Promise<(Reading & Collected<Entry>)[]>
    }
  }
}
