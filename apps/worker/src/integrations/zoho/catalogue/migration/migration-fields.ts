import {
  type MigrationZohoLedger,
  type MigrationZohoRun,
  type ZohoWrite,
  poundsOf,
} from "@auction/artwork-register-contracts";

/** A `Print_Products` record by Zoho API name, values as the migration writes them. */
export function toMigrationZohoRunFields(record: MigrationZohoRun): ZohoWrite {
  return {
    Name: record.name,
    Linked_Original_Artwork: record.linkedOriginalArtwork,
    Run_Role: record.runRole,
    Main_Print_Run: record.mainPrintRun,
    Edition_Type: record.editionType,
    Total_Edition_Quantity: record.totalEditionQuantity,
    Collector_Allocation: record.collectorAllocation,
    Artist_Allocation: record.artistAllocation,
    LAX_Allocation: record.laxAllocation,
    Open_Ratio_Collector: record.openRatioCollector,
    Open_Ratio_Artist: record.openRatioArtist,
    Open_Ratio_LAX: record.openRatioLax,
    Print_Size: record.printSize,
    Print_Paper: record.printPaper,
    Frames_Offered: record.framesOffered,
    Base_Price: record.basePricePence === null ? null : poundsOf(record.basePricePence),
    Proofs_AP: record.proofsAp,
    Proofs_PP: record.proofsPp,
    Proofs_HC: record.proofsHc,
    Proofs_BAT: record.proofsBat,
    Print_Group_ID: record.printGroupId,
    LAX_Run_Ref: record.runRef,
    LAX_First_Sale: record.laxFirstSale,
    LAX_Highest_Number_Allocated: record.laxHighestNumberAllocated,
    LAX_Allocated_COL: record.laxAllocatedCol,
    LAX_Allocated_ART: record.laxAllocatedArt,
    LAX_Allocated_LAX: record.laxAllocatedLax,
    LAX_Price_Floor:
      record.laxPriceFloorPence === null ? null : poundsOf(record.laxPriceFloorPence),
  };
}

/** An `Edition_Ledgers` record by Zoho API name. */
export function toMigrationZohoLedgerFields(ledger: MigrationZohoLedger): ZohoWrite {
  return {
    LAX_Mirror_Key: ledger.mirrorKey,
    Linked_Print_Product_Group: ledger.linkedPrintProductGroup,
    Total_Edition: ledger.totalEdition,
    Assigned_To_Client: ledger.assignedToClient,
    Assigned_To_Artist: ledger.assignedToArtist,
    Assigned_To_LAX: ledger.assignedToLax,
    Print_Sold: ledger.printSold,
    Held_For_Collector: ledger.heldForCollector,
  };
}
