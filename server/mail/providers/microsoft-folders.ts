import type {
  GraphAnswer,
  GraphCollection,
  GraphPage,
  GraphSession,
  SdkApi,
  SdkMailFolder,
  SdkRequest,
} from '../../microsoft/types'
import {
  createMailFolderCollectionResponseFromDiscriminatorValue,
  createMailFolderFromDiscriminatorValue,
} from '@microsoft/msgraph-sdk/models/index.js'
import ProviderError from '../../accounts/provider-error'
import graphClient from '../../microsoft/graph-client'
import httpStatus from '#shared/utils/http-status'

/*
 * The folders of an Outlook mailbox, for the Microsoft mail adapter: the ids of well-known
 * folders, and which folders hold unread mail that waits on the owner. That is every mail
 * folder at any depth, except the skipped well-known folders below with everything inside
 * them, hidden folders (Graph leaves them out unless asked) and search folders, which only
 * show mail kept in other folders. Graph lists the folders of one level at a time, so the
 * tree is walked level by level, one batch per level.
 */

/**
 * Well-known folders whose unread mail does not wait on the owner: deleted mail, junk, the
 * owner's own mail, mail archived or scheduled to come back to the Inbox (Outlook's Archive
 * and Schedule), Skype conversations and Outlook's sync logs.
 */
const SKIPPED_FOLDERS = [
  'deleteditems',
  'junkemail',
  'sentitems',
  'drafts',
  'outbox',
  'archive',
  'scheduled',
  'conversationhistory',
  'syncissues',
]
/** The parent of the top-level folders, by its well-known name. */
const ROOT = 'msgfolderroot'
/** Folder ids in the form of message ids (immutable), as a message's `parentFolderId` is compared with them. */
const HEADERS = graphClient.prefer('IdType="ImmutableId"')
const FOLDER_FIELDS = ['id', 'childFolderCount', 'unreadItemCount']
/** Folders per page; Graph's default is 10. */
const FOLDER_PAGE = 100
const SEARCH_FOLDER = '#microsoft.graph.mailSearchFolder'

interface Folder {
  id: string
  childFolderCount: number
  unreadItemCount: number
}

/** A folder of a listing, or `undefined` for a search folder or an entry without an id. */
function parseFolder(value: SdkMailFolder): Folder | undefined {
  if (!value.id || value.odataType === SEARCH_FOLDER) {
    return undefined
  }
  return {
    id: value.id,
    childFolderCount: value.childFolderCount ?? 0,
    unreadItemCount: value.unreadItemCount ?? 0,
  }
}

const FOLDERS: GraphCollection<SdkMailFolder, Folder> = {
  page: createMailFolderCollectionResponseFromDiscriminatorValue,
  headers: HEADERS,
  parse: parseFolder,
}

/** The requests that look up these well-known folders, for a batch that `wellKnownIds` then reads. */
function wellKnownLookups(api: SdkApi, names: readonly string[]): SdkRequest[] {
  return names.map(name =>
    api.me.mailFolders
      .byMailFolderId(name)
      .toGetRequestInformation({ queryParameters: { select: ['id'] }, headers: HEADERS }),
  )
}

/**
 * The ids of the well-known folders that the mailbox has, from the answers to their lookups,
 * in the order of `names`. A 404 is a folder the mailbox lacks (such as Archive before its
 * first use); any other failure throws, so a skipped folder is never read by mistake.
 */
function wellKnownIds(names: readonly string[], answers: readonly GraphAnswer[]): Set<string> {
  const ids = new Set<string>()
  for (const [index, name] of names.entries()) {
    const answer = answers[index]
    const folder =
      answer?.status === httpStatus.notFound
        ? undefined
        : answer?.read<SdkMailFolder>(createMailFolderFromDiscriminatorValue)
    if (folder && !folder.id) {
      throw new ProviderError(
        'unavailable',
        `Microsoft Graph found the ${name} folder without an id`,
      )
    }
    if (folder?.id) {
      ids.add(folder.id)
    }
  }
  return ids
}

/** The request for the first page of the child folders of a folder. */
function childrenRequest(api: SdkApi, parentId: string): SdkRequest {
  return api.me.mailFolders.byMailFolderId(parentId).childFolders.toGetRequestInformation({
    queryParameters: { select: FOLDER_FIELDS, top: FOLDER_PAGE },
    headers: HEADERS,
  })
}

/** The child folders of a folder, every page of them, from the answer to its first page. */
async function childrenOf(
  session: GraphSession,
  answer: GraphAnswer | undefined,
): Promise<Folder[]> {
  const page = answer?.read<GraphPage<SdkMailFolder>>(
    createMailFolderCollectionResponseFromDiscriminatorValue,
  )
  const limit = Number.POSITIVE_INFINITY
  const { entries } = await session.collect(page, { limit, collection: FOLDERS })
  return entries
}

/** The ids of the folders that have folders inside them. */
function parentIdsOf(folders: readonly Folder[]): string[] {
  return folders.filter(folder => folder.childFolderCount > 0).map(folder => folder.id)
}

/**
 * Every folder below the root that is not skipped, nor inside a skipped one. The first batch
 * also looks up the skipped folders.
 */
async function walk(session: GraphSession): Promise<Folder[]> {
  const { api } = session
  const first = await session.batch([
    ...wellKnownLookups(api, SKIPPED_FOLDERS),
    childrenRequest(api, ROOT),
  ])
  const skipped = wellKnownIds(SKIPPED_FOLDERS, first)
  const top = await childrenOf(session, first.at(-1))
  let level = top.filter(folder => !skipped.has(folder.id))
  const found = [...level]
  let parentIds = parentIdsOf(level)
  while (parentIds.length > 0) {
    // Each level names the parents of the next one
    // eslint-disable-next-line eslint/no-await-in-loop
    const answers = await session.batch(parentIds.map(id => childrenRequest(api, id)))
    // eslint-disable-next-line eslint/no-await-in-loop
    const children = await Promise.all(answers.map(answer => childrenOf(session, answer)))
    level = children.flat().filter(folder => !skipped.has(folder.id))
    found.push(...level)
    parentIds = parentIdsOf(level)
  }
  return found
}

/** The ids of the folders with unread mail that waits on the owner. */
async function unreadFolderIds(session: GraphSession): Promise<string[]> {
  const walked = await walk(session)
  return walked.filter(folder => folder.unreadItemCount > 0).map(folder => folder.id)
}

const microsoftFolders = { wellKnownLookups, wellKnownIds, unreadFolderIds }

export default microsoftFolders
